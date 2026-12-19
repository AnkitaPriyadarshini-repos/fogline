import fs from "node:fs";
import path from "node:path";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { InvokeCommand, LambdaClient } from "@aws-sdk/client-lambda";
import { PublishCommand, SNSClient } from "@aws-sdk/client-sns";
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  ScanCommand,
} from "@aws-sdk/lib-dynamodb";
import runtimeConfigJson from "./amplify-runtime-config.json";
import {
  buildSnsAlertPayload,
  evaluateAlertDeduplication,
  evaluateTripRisk,
  FOG_MULTIPLIER_BY_LEVEL,
} from "./risk-engine";
import { createSeedState } from "./sample-routes";
import type {
  AlertDispatchRecord,
  AuditEvent,
  BackendMode,
  CreateTripInput,
  FallbackTrain,
  IngestionSource,
  StoreSnapshot,
  TripRecord,
} from "./types";

interface AwsConfig {
  region: string;
  tableName: string | null;
  topicArn: string | null;
  lambdaName: string | null;
}

interface MemoryStoreState {
  trips: TripRecord[];
  alertLog: AlertDispatchRecord[];
  lastPolledAt: string;
}

declare global {
  var __foglineMemoryStore: MemoryStoreState | undefined;
}

function getMemoryStore(): MemoryStoreState {
  if (!globalThis.__foglineMemoryStore) {
    const seeded = createSeedState();
    globalThis.__foglineMemoryStore = {
      trips: seeded.trips,
      alertLog: seeded.alertLog,
      lastPolledAt: new Date().toISOString(),
    };
  }
  return globalThis.__foglineMemoryStore;
}

function readAmplifyCustomOutputs(): Record<string, unknown> | null {
  try {
    const outputsPath = path.join(process.cwd(), "amplify_outputs.json");
    if (fs.existsSync(outputsPath)) {
      const raw = fs.readFileSync(outputsPath, "utf8");
      const parsed = JSON.parse(raw) as { custom?: Record<string, unknown> };
      if (parsed.custom) return parsed.custom;
    }
  } catch {
    // Fall through to build-bundled runtime config
  }
  if (
    runtimeConfigJson &&
    typeof runtimeConfigJson === "object" &&
    Object.keys(runtimeConfigJson).length > 0
  ) {
    return runtimeConfigJson as Record<string, unknown>;
  }
  return null;
}

export function resolveAwsConfig(): AwsConfig {
  const custom = readAmplifyCustomOutputs();
  const region =
    process.env.FOGLINE_AWS_REGION ||
    process.env.AWS_REGION ||
    (typeof custom?.awsRegion === "string" ? custom.awsRegion : null) ||
    "ap-southeast-2";

  const tableName =
    process.env.FOGLINE_TRIPS_TABLE ||
    (typeof custom?.foglineTripsTable === "string"
      ? custom.foglineTripsTable
      : null);

  const topicArn =
    process.env.FOGLINE_SNS_TOPIC_ARN ||
    (typeof custom?.foglineAlertsTopicArn === "string"
      ? custom.foglineAlertsTopicArn
      : null);

  const lambdaName =
    process.env.FOGLINE_RISK_LAMBDA_NAME ||
    (typeof custom?.riskEvaluatorFunctionName === "string"
      ? custom.riskEvaluatorFunctionName
      : null);

  return { region, tableName, topicArn, lambdaName };
}

function hasUsableAwsCredentials(): boolean {
  // On AWS Amplify Hosting / Lambda, AWS_EXECUTION_ENV, AWS_LAMBDA_FUNCTION_NAME, or IAM role credentials exist;
  // locally, explicit AWS_ACCESS_KEY_ID or AWS_PROFILE indicates active AWS creds.
  return Boolean(
    process.env.AWS_ACCESS_KEY_ID ||
      process.env.AWS_PROFILE ||
      process.env.AWS_EXECUTION_ENV ||
      process.env.AWS_LAMBDA_FUNCTION_NAME ||
      process.env.AWS_CONTAINER_CREDENTIALS_RELATIVE_URI ||
      process.env.FOGLINE_FORCE_AWS_LIVE === "true"
  );
}

function createDocClient(region: string): DynamoDBDocumentClient {
  const ddb = new DynamoDBClient({ region });
  return DynamoDBDocumentClient.from(ddb, {
    marshallOptions: { removeUndefinedValues: true },
  });
}

function sortTripsByPriority(trips: TripRecord[]): TripRecord[] {
  const rank: Record<string, number> = {
    MISS_LIKELY: 0,
    WATCH: 1,
    SAFE: 2,
  };
  return [...trips].sort((a, b) => {
    const diff = (rank[a.evaluation.status] ?? 9) - (rank[b.evaluation.status] ?? 9);
    if (diff !== 0) return diff;
    return b.evaluation.riskScore - a.evaluation.riskScore;
  });
}

function applySimulationToTrip(
  trip: TripRecord,
  options: { deltaMin?: number; reset?: boolean },
  transport: "AWS SNS" | "SIMULATION SNS",
  nowIso: string
): {
  updatedTrip: TripRecord;
  alertEntry: AlertDispatchRecord | null;
} {
  const previousStatus = trip.evaluation.status;
  const nextDelayMin = options.reset
    ? trip.baselineDelayMin
    : Math.max(0, trip.currentDelayMin + (options.deltaMin ?? 0));

  const evaluation = evaluateTripRisk(trip, nextDelayMin);

  if (options.reset) {
    const resetAudit: AuditEvent = {
      id: `evt-reset-${Date.now()}`,
      timestamp: nowIso,
      source: "Simulator",
      action: "Delay Profile Reset",
      detail: `Restored baseline fog delay (+${trip.baselineDelayMin}m) -> ${evaluation.status} (netMargin=${evaluation.netMarginMin}m)`,
      status: "OK",
    };

    const updatedTrip: TripRecord = {
      ...trip,
      currentDelayMin: nextDelayMin,
      lastAlertAt: evaluation.status === "MISS_LIKELY" ? trip.lastAlertAt : null,
      lastAlertDelayMin:
        evaluation.status === "MISS_LIKELY" ? trip.lastAlertDelayMin : null,
      evaluation,
      auditTrail: [resetAudit, ...trip.auditTrail].slice(0, 12),
      updatedAt: nowIso,
    };
    return { updatedTrip, alertEntry: null };
  }

  const decision = evaluateAlertDeduplication({
    tripId: trip.id,
    previousStatus,
    nextStatus: evaluation.status,
    currentDelayMin: nextDelayMin,
    lastAlertDelayMin: trip.lastAlertDelayMin,
    lastAlertAt: trip.lastAlertAt,
  });

  const newEvents: AuditEvent[] = [
    {
      id: `evt-sim-${Date.now()}`,
      timestamp: nowIso,
      source: "Lambda",
      action: `Evaluated +${options.deltaMin ?? 0}m Fog Delay`,
      detail: `Delay ${trip.currentDelayMin}m -> ${nextDelayMin}m | netMargin=${evaluation.netMarginMin}m | risk=${evaluation.riskScore.toFixed(2)} | ${previousStatus} -> ${evaluation.status}`,
      status: evaluation.status === "MISS_LIKELY" ? "ALERT" : "OK",
    },
    {
      id: `evt-ddb-${Date.now() + 1}`,
      timestamp: nowIso,
      source: "DynamoDB",
      action: "UpdateItem FoglineTrips",
      detail: `Persisted status=${evaluation.status}, effectiveBuffer=${evaluation.effectiveBufferMin}m`,
      status: "OK",
    },
  ];

  let alertEntry: AlertDispatchRecord | null = null;
  if (evaluation.status === "MISS_LIKELY" || previousStatus === "MISS_LIKELY") {
    alertEntry = buildSnsAlertPayload({
      trip,
      evaluation,
      decision,
      previousStatus,
      transport,
      nowIso,
    });

    newEvents.unshift({
      id: `evt-sns-${Date.now() + 2}`,
      timestamp: nowIso,
      source: "SNS",
      action: decision.shouldAlert
        ? "Published fogline-alerts"
        : "Alert Deduplicated",
      detail: decision.reason,
      status: decision.shouldAlert ? "ALERT" : "SUPPRESSED",
    });
  }

  const updatedTrip: TripRecord = {
    ...trip,
    currentDelayMin: nextDelayMin,
    lastAlertAt: decision.shouldAlert ? nowIso : trip.lastAlertAt,
    lastAlertDelayMin: decision.shouldAlert
      ? nextDelayMin
      : trip.lastAlertDelayMin,
    alertCount: decision.shouldAlert ? trip.alertCount + 1 : trip.alertCount,
    evaluation,
    auditTrail: [...newEvents, ...trip.auditTrail].slice(0, 12),
    updatedAt: nowIso,
  };

  return { updatedTrip, alertEntry };
}

function buildFallbackCandidatesForTrip(input: CreateTripInput): FallbackTrain[] {
  const leg2DepMs = Date.parse(input.leg2ScheduledDep);
  const leg2ArrMs = Date.parse(input.leg2ScheduledArr);
  const durationMs =
    !Number.isNaN(leg2DepMs) && !Number.isNaN(leg2ArrMs) && leg2ArrMs > leg2DepMs
      ? leg2ArrMs - leg2DepMs
      : 7 * 60 * 60_000;

  const baseDep = Number.isNaN(leg2DepMs) ? Date.now() : leg2DepMs;

  return [
    {
      trainNumber: `${Number.parseInt(input.leg2TrainNumber, 10) + 12 || 12904}`,
      trainName: `${input.transferCode}–${input.toCode} Fog Relief SF Exp`,
      fromCode: input.transferCode.toUpperCase(),
      toCode: input.toCode.toUpperCase(),
      scheduledDep: new Date(baseDep + 80 * 60_000).toISOString(),
      scheduledArr: new Date(baseDep + 80 * 60_000 + durationMs).toISOString(),
      platform: "PF-04",
      seatClassSummary: "2A / 3A Available",
    },
    {
      trainNumber: `${Number.parseInt(input.leg2TrainNumber, 10) + 28 || 12920}`,
      trainName: `${input.transferCode}–${input.toCode} Overnight Express`,
      fromCode: input.transferCode.toUpperCase(),
      toCode: input.toCode.toUpperCase(),
      scheduledDep: new Date(baseDep + 165 * 60_000).toISOString(),
      scheduledArr: new Date(baseDep + 165 * 60_000 + durationMs).toISOString(),
      platform: "PF-06",
      seatClassSummary: "3A / SL Available",
    },
  ];
}

export async function getStoreSnapshot(): Promise<StoreSnapshot> {
  const aws = resolveAwsConfig();
  const mem = getMemoryStore();
  const hasCredentials = hasUsableAwsCredentials();
  let lastAwsError: string | undefined;

  if (aws.tableName && hasCredentials) {
    try {
      const client = createDocClient(aws.region);
      const scan = await client.send(
        new ScanCommand({ TableName: aws.tableName })
      );
      let items = (scan.Items ?? []) as TripRecord[];

      if (items.length === 0) {
        // Seed initial 3 corridors into DynamoDB on first boot
        const seeded = createSeedState();
        for (const item of seeded.trips) {
          await client.send(
            new PutCommand({ TableName: aws.tableName, Item: item })
          );
        }
        items = seeded.trips;
      }

      return {
        mode: "AWS LIVE",
        region: aws.region,
        trips: sortTripsByPriority(items),
        alertLog: mem.alertLog,
        lastPolledAt: new Date().toISOString(),
        diagnostics: {
          hasTableName: true,
          hasTopicArn: Boolean(aws.topicArn),
          hasLambdaName: Boolean(aws.lambdaName),
          hasCredentials,
          tableName: aws.tableName,
          topicArn: aws.topicArn,
          lambdaName: aws.lambdaName,
        },
      };
    } catch (error) {
      lastAwsError = error instanceof Error ? error.message : String(error);
      console.warn(
        "[fogline/store] DynamoDB unavailable, falling back to SIMULATION FALLBACK:",
        lastAwsError
      );
    }
  }

  return {
    mode: "SIMULATION FALLBACK",
    region: aws.region,
    trips: sortTripsByPriority(mem.trips),
    alertLog: mem.alertLog,
    lastPolledAt: mem.lastPolledAt,
    diagnostics: {
      hasTableName: Boolean(aws.tableName),
      hasTopicArn: Boolean(aws.topicArn),
      hasLambdaName: Boolean(aws.lambdaName),
      hasCredentials,
      tableName: aws.tableName,
      topicArn: aws.topicArn,
      lambdaName: aws.lambdaName,
      lastAwsError,
    },
  };
}

export async function createTrip(input: CreateTripInput): Promise<{
  trip: TripRecord;
  mode: BackendMode;
  alertEntry: AlertDispatchRecord | null;
}> {
  const aws = resolveAwsConfig();
  const mem = getMemoryStore();
  const nowIso = new Date().toISOString();

  const fogLevel = input.fogCorridorLevel ?? "MODERATE";
  const multiplier = FOG_MULTIPLIER_BY_LEVEL[fogLevel];
  const initialDelayMin = Math.max(0, input.initialDelayMin ?? 10);

  const fromCode = input.fromCode.trim().toUpperCase();
  const transferCode = input.transferCode.trim().toUpperCase();
  const toCode = input.toCode.trim().toUpperCase();

  const id = `trip-${fromCode.toLowerCase()}-${transferCode.toLowerCase()}-${toCode.toLowerCase()}-${Date.now().toString(36)}`;
  const candidateFallbacks = buildFallbackCandidatesForTrip(input);

  const baseTrip: Omit<TripRecord, "evaluation" | "auditTrail" | "updatedAt"> = {
    id,
    corridorLabel: `${fromCode} → ${transferCode} → ${toCode}`,
    corridorTag: `${fogLevel} WINTER FOG CORRIDOR`,
    fogCorridorLevel: fogLevel,
    fogSeverityMultiplier: multiplier,
    leg1: {
      trainNumber: input.leg1TrainNumber.trim(),
      trainName: input.leg1TrainName.trim(),
      fromCode,
      fromName: input.fromName.trim() || fromCode,
      toCode: transferCode,
      toName: input.transferName.trim() || transferCode,
      scheduledDep: input.leg1ScheduledDep,
      scheduledArr: input.leg1ScheduledArr,
      platform: input.leg1Platform?.trim() || "PF-01",
    },
    leg2: {
      trainNumber: input.leg2TrainNumber.trim(),
      trainName: input.leg2TrainName.trim(),
      fromCode: transferCode,
      fromName: input.transferName.trim() || transferCode,
      toCode,
      toName: input.toName.trim() || toCode,
      scheduledDep: input.leg2ScheduledDep,
      scheduledArr: input.leg2ScheduledArr,
      platform: input.leg2Platform?.trim() || "PF-02",
    },
    stationTransferMin: Math.max(1, input.stationTransferMin),
    personalBufferMin: Math.max(0, input.personalBufferMin),
    baselineDelayMin: initialDelayMin,
    currentDelayMin: initialDelayMin,
    alertEmail: input.alertEmail.trim(),
    lastAlertAt: null,
    lastAlertDelayMin: null,
    alertCount: 0,
    candidateFallbacks,
  };

  const evaluation = evaluateTripRisk(baseTrip, initialDelayMin);
  const auditTrail: AuditEvent[] = [
    {
      id: `evt-create-${Date.now()}`,
      timestamp: nowIso,
      source: "DynamoDB",
      action: "PutItem New Corridor",
      detail: `Registered ${baseTrip.corridorLabel} (${evaluation.status}, netMargin=${evaluation.netMarginMin}m)`,
      status: evaluation.status === "MISS_LIKELY" ? "ALERT" : "OK",
    },
  ];

  let trip: TripRecord = {
    ...baseTrip,
    evaluation,
    auditTrail,
    updatedAt: nowIso,
  };

  let alertEntry: AlertDispatchRecord | null = null;
  let mode: BackendMode = "SIMULATION FALLBACK";

  if (evaluation.status === "MISS_LIKELY") {
    const decision = evaluateAlertDeduplication({
      tripId: trip.id,
      previousStatus: "WATCH",
      nextStatus: "MISS_LIKELY",
      currentDelayMin: initialDelayMin,
      lastAlertDelayMin: null,
      lastAlertAt: null,
    });
    alertEntry = buildSnsAlertPayload({
      trip,
      evaluation,
      decision,
      previousStatus: "WATCH",
      transport:
        aws.topicArn && hasUsableAwsCredentials()
          ? "AWS SNS"
          : "SIMULATION SNS",
      nowIso,
    });
    trip = {
      ...trip,
      lastAlertAt: nowIso,
      lastAlertDelayMin: initialDelayMin,
      alertCount: 1,
    };
    mem.alertLog = [alertEntry, ...mem.alertLog].slice(0, 25);
  }

  if (aws.tableName && hasUsableAwsCredentials()) {
    try {
      const client = createDocClient(aws.region);
      await client.send(
        new PutCommand({ TableName: aws.tableName, Item: trip })
      );
      if (alertEntry && !alertEntry.suppressed && aws.topicArn) {
        const sns = new SNSClient({ region: aws.region });
        await sns.send(
          new PublishCommand({
            TopicArn: aws.topicArn,
            Subject: alertEntry.subject.slice(0, 100),
            Message: alertEntry.bodyPreview,
          })
        );
      }
      mode = "AWS LIVE";
    } catch (error) {
      console.warn(
        "[fogline/store] AWS createTrip failed, storing in memory:",
        error instanceof Error ? error.message : String(error)
      );
    }
  }

  mem.trips = [trip, ...mem.trips];
  mem.lastPolledAt = nowIso;

  return { trip, mode, alertEntry };
}

export async function simulateTripDelay(params: {
  tripId: string;
  deltaMin?: number;
  reset?: boolean;
}): Promise<{
  trip: TripRecord;
  alertEntry: AlertDispatchRecord | null;
  mode: BackendMode;
}> {
  const aws = resolveAwsConfig();
  const mem = getMemoryStore();
  const nowIso = new Date().toISOString();

  if (aws.tableName && hasUsableAwsCredentials()) {
    try {
      const client = createDocClient(aws.region);
      const existingRes = await client.send(
        new GetCommand({
          TableName: aws.tableName,
          Key: { id: params.tripId },
        })
      );

      let existingTrip = existingRes.Item as TripRecord | undefined;
      if (!existingTrip) {
        existingTrip = mem.trips.find((t) => t.id === params.tripId);
      }

      if (existingTrip) {
        // Prefer invoking the deployed risk-evaluator Lambda if configured
        if (aws.lambdaName && !params.reset) {
          try {
            const lambda = new LambdaClient({ region: aws.region });
            await lambda.send(
              new InvokeCommand({
                FunctionName: aws.lambdaName,
                InvocationType: "RequestResponse",
                Payload: Buffer.from(
                  JSON.stringify({
                    mode: "SIMULATE",
                    tripId: params.tripId,
                    deltaMin: params.deltaMin ?? 0,
                  })
                ),
              })
            );
          } catch (lambdaErr) {
            console.warn(
              "[fogline/store] Lambda invoke fallback to direct DDB+SNS:",
              lambdaErr instanceof Error ? lambdaErr.message : String(lambdaErr)
            );
          }
        }

        const { updatedTrip, alertEntry } = applySimulationToTrip(
          existingTrip,
          params,
          "AWS SNS",
          nowIso
        );

        await client.send(
          new PutCommand({ TableName: aws.tableName, Item: updatedTrip })
        );

        if (alertEntry && !alertEntry.suppressed && aws.topicArn) {
          const sns = new SNSClient({ region: aws.region });
          await sns.send(
            new PublishCommand({
              TopicArn: aws.topicArn,
              Subject: alertEntry.subject.slice(0, 100),
              Message: alertEntry.bodyPreview,
            })
          );
        }

        if (alertEntry) {
          mem.alertLog = [alertEntry, ...mem.alertLog].slice(0, 25);
        }
        mem.trips = mem.trips.map((t) =>
          t.id === updatedTrip.id ? updatedTrip : t
        );
        mem.lastPolledAt = nowIso;

        return { trip: updatedTrip, alertEntry, mode: "AWS LIVE" };
      }
    } catch (error) {
      console.warn(
        "[fogline/store] AWS simulate failed, falling back to local simulation:",
        error instanceof Error ? error.message : String(error)
      );
    }
  }

  const target = mem.trips.find((t) => t.id === params.tripId);
  if (!target) {
    throw new Error(`Trip not found: ${params.tripId}`);
  }

  const { updatedTrip, alertEntry } = applySimulationToTrip(
    target,
    params,
    "SIMULATION SNS",
    nowIso
  );

  mem.trips = mem.trips.map((t) => (t.id === updatedTrip.id ? updatedTrip : t));
  if (alertEntry) {
    mem.alertLog = [alertEntry, ...mem.alertLog].slice(0, 25);
  }
  mem.lastPolledAt = nowIso;

  return {
    trip: updatedTrip,
    alertEntry,
    mode: "SIMULATION FALLBACK",
  };
}

export async function pollAllViaEventBridge(): Promise<{
  snapshot: StoreSnapshot;
  polledCount: number;
  suppressedCount: number;
}> {
  const aws = resolveAwsConfig();
  const mem = getMemoryStore();
  const nowIso = new Date().toISOString();

  function applyPollAudit(
    trip: TripRecord,
    transport: "AWS SNS" | "SIMULATION SNS"
  ): { updated: TripRecord; suppressedAlert: AlertDispatchRecord | null } {
    const evaluation = evaluateTripRisk(trip, trip.currentDelayMin);
    const decision = evaluateAlertDeduplication({
      tripId: trip.id,
      previousStatus: trip.evaluation.status,
      nextStatus: evaluation.status,
      currentDelayMin: trip.currentDelayMin,
      lastAlertDelayMin: trip.lastAlertDelayMin,
      lastAlertAt: trip.lastAlertAt,
    });

    const events: AuditEvent[] = [
      {
        id: `evt-eb-poll-${trip.id}-${Date.now()}`,
        timestamp: nowIso,
        source: "EventBridge",
        action: "Manual 5m Fog Scan",
        detail: `Re-evaluated ${trip.leg1.trainNumber} → ${trip.leg2.trainNumber} (+${trip.currentDelayMin}m delay, netMargin=${evaluation.netMarginMin}m)`,
        status: evaluation.status === "MISS_LIKELY" ? "ALERT" : "OK",
      },
    ];

    let suppressedAlert: AlertDispatchRecord | null = null;
    if (evaluation.status === "MISS_LIKELY" && !decision.shouldAlert) {
      suppressedAlert = buildSnsAlertPayload({
        trip,
        evaluation,
        decision,
        previousStatus: trip.evaluation.status,
        transport,
        nowIso,
      });
      events.unshift({
        id: `evt-sns-dedup-${trip.id}-${Date.now() + 1}`,
        timestamp: nowIso,
        source: "SNS",
        action: "Poll Alert Deduplicated",
        detail: decision.reason,
        status: "SUPPRESSED",
      });
    }

    return {
      updated: {
        ...trip,
        evaluation,
        auditTrail: [...events, ...trip.auditTrail].slice(0, 12),
        updatedAt: nowIso,
      },
      suppressedAlert,
    };
  }

  let suppressedCount = 0;

  if (aws.tableName && hasUsableAwsCredentials()) {
    try {
      if (aws.lambdaName) {
        const lambda = new LambdaClient({ region: aws.region });
        await lambda.send(
          new InvokeCommand({
            FunctionName: aws.lambdaName,
            InvocationType: "RequestResponse",
            Payload: Buffer.from(
              JSON.stringify({
                source: "aws.events",
                "detail-type": "Scheduled Event",
                detail: { trigger: "manual-console-poll" },
              })
            ),
          })
        );
      }

      const client = createDocClient(aws.region);
      const scan = await client.send(
        new ScanCommand({ TableName: aws.tableName })
      );
      const items = (scan.Items ?? []) as TripRecord[];
      const updatedItems: TripRecord[] = [];

      for (const item of items) {
        const { updated, suppressedAlert } = applyPollAudit(item, "AWS SNS");
        await client.send(
          new PutCommand({ TableName: aws.tableName, Item: updated })
        );
        updatedItems.push(updated);
        if (suppressedAlert) {
          suppressedCount += 1;
          mem.alertLog = [suppressedAlert, ...mem.alertLog].slice(0, 25);
        }
      }

      mem.trips = updatedItems;
      mem.lastPolledAt = nowIso;

      return {
        snapshot: {
          mode: "AWS LIVE",
          region: aws.region,
          trips: sortTripsByPriority(updatedItems),
          alertLog: mem.alertLog,
          lastPolledAt: nowIso,
        },
        polledCount: updatedItems.length,
        suppressedCount,
      };
    } catch (error) {
      console.warn(
        "[fogline/store] AWS EventBridge poll fallback to simulation:",
        error instanceof Error ? error.message : String(error)
      );
    }
  }

  const updatedTrips: TripRecord[] = [];
  for (const trip of mem.trips) {
    const { updated, suppressedAlert } = applyPollAudit(
      trip,
      "SIMULATION SNS"
    );
    updatedTrips.push(updated);
    if (suppressedAlert) {
      suppressedCount += 1;
      mem.alertLog = [suppressedAlert, ...mem.alertLog].slice(0, 25);
    }
  }

  mem.trips = updatedTrips;
  mem.lastPolledAt = nowIso;

  return {
    snapshot: {
      mode: "SIMULATION FALLBACK",
      region: aws.region,
      trips: sortTripsByPriority(updatedTrips),
      alertLog: mem.alertLog,
      lastPolledAt: nowIso,
    },
    polledCount: updatedTrips.length,
    suppressedCount,
  };
}

export interface WebhookIngestInput {
  trainNo: string;
  stationCode: string;
  delayMin: number;
  visibilityMeters?: number;
  source?: IngestionSource;
}

export async function ingestExternalWebhook(input: WebhookIngestInput): Promise<{
  trip: TripRecord;
  alertEntry: AlertDispatchRecord | null;
  mode: BackendMode;
  source: IngestionSource;
}> {
  const aws = resolveAwsConfig();
  const mem = getMemoryStore();
  const nowIso = new Date().toISOString();
  const source: IngestionSource = input.source ?? "NTES";
  const normalizedTrain = input.trainNo.trim();
  const normalizedStation = input.stationCode.trim().toUpperCase();
  const nextDelayMin = Math.max(0, Math.round(input.delayMin));

  function buildUpdatedTrip(
    target: TripRecord,
    transport: "AWS SNS" | "SIMULATION SNS"
  ): {
    updatedTrip: TripRecord;
    alertEntry: AlertDispatchRecord | null;
    shouldPublishSns: boolean;
  } {
    const previousStatus = target.evaluation.status;
    const evaluation = evaluateTripRisk(target, nextDelayMin);
    const decision = evaluateAlertDeduplication({
      tripId: target.id,
      previousStatus,
      nextStatus: evaluation.status,
      currentDelayMin: nextDelayMin,
      lastAlertDelayMin: target.lastAlertDelayMin,
      lastAlertAt: target.lastAlertAt,
    });

    const visLabel =
      typeof input.visibilityMeters === "number"
        ? `, ${Math.round(input.visibilityMeters)}m visibility`
        : "";

    const newEvents: AuditEvent[] = [
      {
        id: `evt-webhook-${source.toLowerCase()}-${Date.now()}`,
        timestamp: nowIso,
        source,
        action: `${source} Telemetry Ingest`,
        detail: `Train ${normalizedTrain} @ ${normalizedStation} reported +${nextDelayMin}m delay${visLabel} -> ${evaluation.status} (netMargin=${evaluation.netMarginMin}m)`,
        status: evaluation.status === "MISS_LIKELY" ? "ALERT" : "OK",
      },
    ];

    let alertEntry: AlertDispatchRecord | null = null;
    if (evaluation.status === "MISS_LIKELY" || previousStatus === "MISS_LIKELY") {
      alertEntry = buildSnsAlertPayload({
        trip: target,
        evaluation,
        decision,
        previousStatus,
        transport,
        nowIso,
      });

      newEvents.unshift({
        id: `evt-sns-wh-${Date.now() + 1}`,
        timestamp: nowIso,
        source: "SNS",
        action: decision.shouldAlert
          ? "Published fogline-alerts"
          : "Alert Deduplicated",
        detail: decision.reason,
        status: decision.shouldAlert ? "ALERT" : "SUPPRESSED",
      });
    }

    const updatedTrip: TripRecord = {
      ...target,
      currentDelayMin: nextDelayMin,
      visibilityMeters:
        typeof input.visibilityMeters === "number"
          ? Math.max(10, Math.round(input.visibilityMeters))
          : target.visibilityMeters,
      lastAlertAt: decision.shouldAlert ? nowIso : target.lastAlertAt,
      lastAlertDelayMin: decision.shouldAlert
        ? nextDelayMin
        : target.lastAlertDelayMin,
      alertCount: decision.shouldAlert
        ? target.alertCount + 1
        : target.alertCount,
      evaluation,
      auditTrail: [...newEvents, ...target.auditTrail].slice(0, 12),
      updatedAt: nowIso,
    };

    return {
      updatedTrip,
      alertEntry,
      shouldPublishSns: Boolean(decision.shouldAlert),
    };
  }

  function findMatch(trips: TripRecord[]): TripRecord | undefined {
    return (
      trips.find((t) => t.leg1.trainNumber === normalizedTrain) ??
      trips.find(
        (t) =>
          t.leg1.toCode === normalizedStation ||
          t.leg1.fromCode === normalizedStation
      )
    );
  }

  if (aws.tableName && hasUsableAwsCredentials()) {
    try {
      const client = createDocClient(aws.region);
      const scan = await client.send(
        new ScanCommand({ TableName: aws.tableName })
      );
      const items = (scan.Items ?? []) as TripRecord[];
      const target = findMatch(items);
      if (!target) {
        throw new Error(
          `No monitored corridor matched train ${normalizedTrain} at ${normalizedStation}.`
        );
      }

      const { updatedTrip, alertEntry, shouldPublishSns } = buildUpdatedTrip(
        target,
        "AWS SNS"
      );

      await client.send(
        new PutCommand({ TableName: aws.tableName, Item: updatedTrip })
      );

      if (shouldPublishSns && alertEntry && aws.topicArn) {
        const sns = new SNSClient({ region: aws.region });
        await sns.send(
          new PublishCommand({
            TopicArn: aws.topicArn,
            Subject: alertEntry.subject.slice(0, 100),
            Message: alertEntry.bodyPreview,
          })
        );
      }

      if (alertEntry) {
        mem.alertLog = [alertEntry, ...mem.alertLog].slice(0, 25);
      }
      mem.trips = items.map((t) => (t.id === updatedTrip.id ? updatedTrip : t));
      mem.lastPolledAt = nowIso;

      return { trip: updatedTrip, alertEntry, mode: "AWS LIVE", source };
    } catch (error) {
      if (
        error instanceof Error &&
        error.message.startsWith("No monitored corridor matched")
      ) {
        throw error;
      }
      console.warn(
        "[fogline/store] AWS webhook ingest fallback to memory:",
        error instanceof Error ? error.message : String(error)
      );
    }
  }

  const target = findMatch(mem.trips);
  if (!target) {
    throw new Error(
      `No monitored corridor matched train ${normalizedTrain} at ${normalizedStation}.`
    );
  }

  const { updatedTrip, alertEntry } = buildUpdatedTrip(target, "SIMULATION SNS");
  mem.trips = mem.trips.map((t) => (t.id === updatedTrip.id ? updatedTrip : t));
  if (alertEntry) {
    mem.alertLog = [alertEntry, ...mem.alertLog].slice(0, 25);
  }
  mem.lastPolledAt = nowIso;

  return {
    trip: updatedTrip,
    alertEntry,
    mode: "SIMULATION FALLBACK",
    source,
  };
}
