import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineBackend } from "@aws-amplify/backend";
import { Duration, RemovalPolicy, Stack } from "aws-cdk-lib";
import * as cloudwatch from "aws-cdk-lib/aws-cloudwatch";
import * as cloudwatch_actions from "aws-cdk-lib/aws-cloudwatch-actions";
import * as dynamodb from "aws-cdk-lib/aws-dynamodb";
import * as events from "aws-cdk-lib/aws-events";
import * as targets from "aws-cdk-lib/aws-events-targets";
import * as destinations from "aws-cdk-lib/aws-lambda-destinations";
import * as sns from "aws-cdk-lib/aws-sns";
import * as subscriptions from "aws-cdk-lib/aws-sns-subscriptions";
import * as sqs from "aws-cdk-lib/aws-sqs";
import { riskEvaluator } from "./functions/risk-evaluator/resource";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const constantsFromHere = path.resolve(
  currentDir,
  "../src/lib/staleness-metric-constants.json"
);
const constantsFromCwd = path.resolve(
  process.cwd(),
  "src/lib/staleness-metric-constants.json"
);
const stalenessConstants = JSON.parse(
  fs.readFileSync(
    fs.existsSync(constantsFromHere) ? constantsFromHere : constantsFromCwd,
    "utf8"
  )
) as {
  namespace: string;
  metricName: string;
  dimensionName: string;
  dimensionValue: string;
};
const STALENESS_METRIC_NAMESPACE = stalenessConstants.namespace;
const STALENESS_METRIC_NAME = stalenessConstants.metricName;
const STALENESS_METRIC_DIMENSIONS_MAP = {
  [stalenessConstants.dimensionName]: stalenessConstants.dimensionValue,
};

const backend = defineBackend({
  riskEvaluator,
});

const infraStack = backend.createStack("FoglineEventInfra");
const functionStack = Stack.of(backend.riskEvaluator.resources.lambda);

// 1. DynamoDB Table: FoglineTrips
const tripsTable = new dynamodb.Table(infraStack, "FoglineTrips", {
  tableName: "FoglineTrips",
  partitionKey: {
    name: "id",
    type: dynamodb.AttributeType.STRING,
  },
  billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
  removalPolicy: RemovalPolicy.DESTROY,
});

// 2. SNS Topic: fogline-alerts
const alertsTopic = new sns.Topic(infraStack, "FoglineAlertsTopic", {
  topicName: "fogline-alerts",
  displayName: "Fogline Winter Fog Connection Alerts",
});

// 3. Grant Lambda read/write access to DynamoDB and publish access to SNS
tripsTable.grantReadWriteData(backend.riskEvaluator.resources.lambda);
alertsTopic.grantPublish(backend.riskEvaluator.resources.lambda);

// Pass table and topic references as Lambda environment variables
backend.riskEvaluator.addEnvironment("FOGLINE_TRIPS_TABLE", tripsTable.tableName);
backend.riskEvaluator.addEnvironment("FOGLINE_SNS_TOPIC_ARN", alertsTopic.topicArn);

// 4. EventBridge Scheduled Rule + SQS Dead-Letter Queue in the Lambda's own stack (avoids cross-stack cycles)
const evaluatorDlq = new sqs.Queue(functionStack, "FoglineEvaluatorDLQ", {
  queueName: "fogline-evaluator-dlq",
  retentionPeriod: Duration.days(14),
});

const fogPollRule = new events.Rule(
  functionStack,
  "FoglineFiveMinutePollRule",
  {
    ruleName: "fogline-5min-fog-poll",
    description:
      "Polls active winter fog corridors and evaluates connecting train risk every 5 minutes",
    schedule: events.Schedule.rate(Duration.minutes(5)),
  }
);

fogPollRule.addTarget(
  new targets.LambdaFunction(backend.riskEvaluator.resources.lambda, {
    deadLetterQueue: evaluatorDlq,
    retryAttempts: 2,
  })
);

backend.riskEvaluator.resources.lambda.configureAsyncInvoke({
  onFailure: new destinations.SqsDestination(evaluatorDlq),
  retryAttempts: 2,
});

// 5. Dedicated Ops SNS Topic & CloudWatch Alarms (separate from passenger fogline-alerts)
const opsAlertsTopic = new sns.Topic(functionStack, "FoglineOpsAlertsTopic", {
  topicName: "fogline-ops-alerts",
  displayName: "Fogline Infrastructure & DLQ Ops Alarms",
});

const opsEmail = process.env.OPS_EMAIL?.trim();
if (opsEmail) {
  opsAlertsTopic.addSubscription(new subscriptions.EmailSubscription(opsEmail));
}

const opsAlarmAction = new cloudwatch_actions.SnsAction(opsAlertsTopic);

const maxTripStalenessMetric = new cloudwatch.Metric({
  namespace: STALENESS_METRIC_NAMESPACE,
  metricName: STALENESS_METRIC_NAME,
  dimensionsMap: STALENESS_METRIC_DIMENSIONS_MAP,
  period: Duration.minutes(5),
  statistic: "Maximum",
});

const staleEvaluationAlarm = new cloudwatch.Alarm(
  functionStack,
  "FoglineStaleEvaluationAlarm",
  {
    alarmName: "fogline-stale-evaluations",
    alarmDescription:
      "Alarms if MaxTripStalenessSeconds > 600s or datapoints go missing (evaluator stopped).",
    metric: maxTripStalenessMetric,
    threshold: 600,
    comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_THRESHOLD,
    evaluationPeriods: 2,
    treatMissingData: cloudwatch.TreatMissingData.BREACHING,
  }
);
staleEvaluationAlarm.addAlarmAction(opsAlarmAction);
staleEvaluationAlarm.addOkAction(opsAlarmAction);

const lambdaErrorsAlarm = new cloudwatch.Alarm(
  functionStack,
  "FoglineEvaluatorErrorsAlarm",
  {
    alarmName: "fogline-evaluator-errors",
    alarmDescription:
      "Alarms if risk-evaluator Lambda records invocation errors in a 5-minute window.",
    metric: backend.riskEvaluator.resources.lambda.metricErrors({
      period: Duration.minutes(5),
      statistic: "Sum",
    }),
    threshold: 1,
    comparisonOperator:
      cloudwatch.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
    evaluationPeriods: 1,
    treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
  }
);
lambdaErrorsAlarm.addAlarmAction(opsAlarmAction);
lambdaErrorsAlarm.addOkAction(opsAlarmAction);

const dlqAlarm = new cloudwatch.Alarm(
  functionStack,
  "FoglineEvaluatorDlqAlarm",
  {
    alarmName: "fogline-evaluator-dlq-depth",
    alarmDescription:
      "Alarms when failed EventBridge or async Lambda evaluations reach fogline-evaluator-dlq.",
    metric: evaluatorDlq.metricApproximateNumberOfMessagesVisible({
      period: Duration.minutes(5),
      statistic: "Maximum",
    }),
    threshold: 1,
    comparisonOperator:
      cloudwatch.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
    evaluationPeriods: 1,
    treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
  }
);
dlqAlarm.addAlarmAction(opsAlarmAction);
dlqAlarm.addOkAction(opsAlarmAction);

// 6. Expose custom infrastructure outputs to amplify_outputs.json
backend.addOutput({
  custom: {
    foglineTripsTable: tripsTable.tableName,
    foglineAlertsTopicArn: alertsTopic.topicArn,
    foglineOpsAlertsTopicArn: opsAlertsTopic.topicArn,
    riskEvaluatorFunctionName: backend.riskEvaluator.resources.lambda.functionName,
    eventBridgeRuleName: fogPollRule.ruleName,
    evaluatorDlqName: evaluatorDlq.queueName,
    staleAlarmName: staleEvaluationAlarm.alarmName,
    errorsAlarmName: lambdaErrorsAlarm.alarmName,
    dlqAlarmName: dlqAlarm.alarmName,
    awsRegion: infraStack.region,
  },
});
