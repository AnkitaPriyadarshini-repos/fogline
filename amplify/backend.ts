import { defineBackend } from "@aws-amplify/backend";
import { Duration, RemovalPolicy, Stack } from "aws-cdk-lib";
import * as dynamodb from "aws-cdk-lib/aws-dynamodb";
import * as events from "aws-cdk-lib/aws-events";
import * as targets from "aws-cdk-lib/aws-events-targets";
import * as sns from "aws-cdk-lib/aws-sns";
import { riskEvaluator } from "./functions/risk-evaluator/resource";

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

// 4. EventBridge Scheduled Rule in the Lambda's own stack to avoid cross-stack cycles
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
  new targets.LambdaFunction(backend.riskEvaluator.resources.lambda)
);

// 5. Expose custom infrastructure outputs to amplify_outputs.json
backend.addOutput({
  custom: {
    foglineTripsTable: tripsTable.tableName,
    foglineAlertsTopicArn: alertsTopic.topicArn,
    riskEvaluatorFunctionName: backend.riskEvaluator.resources.lambda.functionName,
    eventBridgeRuleName: fogPollRule.ruleName,
    awsRegion: infraStack.region,
  },
});
