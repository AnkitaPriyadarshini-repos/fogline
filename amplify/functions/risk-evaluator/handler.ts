import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { PublishCommand, SNSClient } from "@aws-sdk/client-sns";
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  ScanCommand,
} from "@aws-sdk/lib-dynamodb";
import type { EventBridgeEvent } from "aws-lambda";
import {
  buildSnsAlertPayload,
  evaluateAlertDeduplication,
  evaluateTripRisk,
} from "../../../src/lib/risk-engine";
import {
  buildMaxTripStalenessEmfLog,
  computeMaxTripStalenessSeconds,
} from "../../../src/lib/staleness-metric";
import type { AuditEvent, TripRecord } from "../../../src/lib/types";

interface DirectSimulateEvent {
  mode: "SIMULATE";
  tripId: string;
  deltaMin?: number;
}

interface ForceDlqTestEvent {
  forceDlqTest: true;
  reason?: string;
}

type LambdaInput =
  | EventBridgeEvent<"Scheduled Event", Record<string, unknown>>
  | DirectSimulateEvent
  | ForceDlqTestEvent;

const region = process.env.AWS_REGION || "ap-southeast-2";
const ddbClient = DynamoDBDocumentClient.from(new DynamoDBClient({ region }), {
  marshallOptions: { removeUndefinedValues: true },
});
const snsClient = new SNSClient({ region });

function isDirectSimulate(event: LambdaInput): event is DirectSimulateEvent {
  return (
    typeof event === "object" &&
    event !== null &&
    "mode" in event &&
    event.mode === "SIMULATE"
  );
}

async function processTrip(
  trip: TripRecord,
  tableName: string,
  topicArn: string | undefined,
  deltaMin: number,
  source: "EventBridge" | "Lambda"
): Promise<{ tripId: string; status: string; alerted: boolean }> {
  const nowIso = new Date().toISOString();
  const previousStatus = trip.evaluation.status;
  const nextDelayMin = Math.max(0, trip.currentDelayMin + deltaMin);
  const evaluation = evaluateTripRisk(trip, nextDelayMin);

  const decision = evaluateAlertDeduplication({
    tripId: trip.id,
    previousStatus,
    nextStatus: evaluation.status,
    currentDelayMin: nextDelayMin,
    lastAlertDelayMin: trip.lastAlertDelayMin,
    lastAlertAt: trip.lastAlertAt,
    previousProjectedLeg1Arr: trip.evaluation.projectedLeg1Arr,
    projectedLeg1Arr: evaluation.projectedLeg1Arr,
    nowIso,
  });

  const newEvents: AuditEvent[] = [
    {
      id: `evt-lambda-${Date.now()}`,
      timestamp: nowIso,
      source,
      action:
        source === "EventBridge"
          ? "5m Scheduled Fog Evaluation"
          : `Simulated +${deltaMin}m Delay`,
      detail: `netMargin=${evaluation.netMarginMin}m, risk=${evaluation.riskScore.toFixed(2)}, ${previousStatus} -> ${evaluation.status}`,
      status: evaluation.status === "MISS_LIKELY" ? "ALERT" : "OK",
    },
  ];

  let alerted = false;
  if (decision.shouldAlert && topicArn) {
    const payload = buildSnsAlertPayload({
      trip,
      evaluation,
      decision,
      previousStatus,
      transport: "AWS SNS",
      nowIso,
    });
    const snsRes = await snsClient.send(
      new PublishCommand({
        TopicArn: topicArn,
        Subject: payload.subject.slice(0, 100),
        Message: payload.bodyPreview,
      })
    );
    alerted = true;
    newEvents.unshift({
      id: `evt-sns-${Date.now() + 1}`,
      timestamp: nowIso,
      source: "SNS",
      action: "Published fogline-alerts",
      detail: `${decision.reason}${snsRes.MessageId ? ` | MessageId: ${snsRes.MessageId}` : ""}`,
      status: "ALERT",
    });
  } else if (evaluation.status === "MISS_LIKELY") {
    newEvents.unshift({
      id: `evt-sns-sup-${Date.now() + 1}`,
      timestamp: nowIso,
      source: "SNS",
      action: "Alert Deduplicated",
      detail: decision.reason,
      status: "SUPPRESSED",
    });
  }

  const updated: TripRecord = {
    ...trip,
    currentDelayMin: nextDelayMin,
    lastAlertAt: alerted ? nowIso : trip.lastAlertAt,
    lastAlertDelayMin: alerted ? nextDelayMin : trip.lastAlertDelayMin,
    alertCount: alerted ? trip.alertCount + 1 : trip.alertCount,
    evaluation,
    auditTrail: [...newEvents, ...trip.auditTrail].slice(0, 12),
    lastEvaluatedAt: nowIso,
    updatedAt: nowIso,
  };

  await ddbClient.send(
    new PutCommand({
      TableName: tableName,
      Item: updated,
    })
  );

  return {
    tripId: trip.id,
    status: evaluation.status,
    alerted,
  };
}

export const handler = async (event: LambdaInput) => {
  if (
    process.env.ENABLE_DLQ_TEST_HOOK === "true" &&
    typeof event === "object" &&
    event !== null &&
    "forceDlqTest" in event &&
    event.forceDlqTest === true
  ) {
    throw new Error(
      event.reason || "Intentional async failure to verify Lambda -> SQS DLQ"
    );
  }

  const tableName = process.env.FOGLINE_TRIPS_TABLE || "FoglineTrips";
  const topicArn = process.env.FOGLINE_SNS_TOPIC_ARN;

  if (isDirectSimulate(event)) {
    const existing = await ddbClient.send(
      new GetCommand({
        TableName: tableName,
        Key: { id: event.tripId },
      })
    );
    if (!existing.Item) {
      return { ok: false, error: `Trip ${event.tripId} not found` };
    }
    const result = await processTrip(
      existing.Item as TripRecord,
      tableName,
      topicArn,
      event.deltaMin ?? 0,
      "Lambda"
    );
    return { ok: true, results: [result] };
  }

  // Default: EventBridge 5-minute scheduled evaluation across all monitored trips
  const scan = await ddbClient.send(
    new ScanCommand({
      TableName: tableName,
      FilterExpression: "attribute_not_exists(itemType)",
    })
  );
  const trips = ((scan.Items ?? []) as Array<Record<string, unknown>>).filter(
    (item) =>
      Boolean(item) &&
      typeof item.id === "string" &&
      !item.id.startsWith("dedupe#") &&
      !item.itemType
  ) as unknown as TripRecord[];

  const evalNowMs = Date.now();
  const maxTripStalenessSeconds = computeMaxTripStalenessSeconds(
    trips,
    evalNowMs
  );
  console.log(
    JSON.stringify(
      buildMaxTripStalenessEmfLog(maxTripStalenessSeconds, evalNowMs)
    )
  );

  const results = [];

  for (const trip of trips) {
    const res = await processTrip(trip, tableName, topicArn, 0, "EventBridge");
    results.push(res);
  }

  return {
    ok: true,
    evaluatedCount: results.length,
    maxTripStalenessSeconds,
    results,
  };
};
