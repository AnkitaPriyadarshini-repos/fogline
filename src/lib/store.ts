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
  acquireDynamoDbDedupeLock,
  acquireDynamoDbSnsPublishCap,
  releaseDynamoDbDedupeLock,
} from "./dedupe-lock";
import { fetchAllCorridorJunctionWeather } from "./fog-weather";
import {
  checkMutatingRateLimit,
  extractClientRateBucketKey,
} from "./rate-limit";
import {
  buildSnsAlertPayload,
  evaluateAlertDeduplication,
  evaluateTripRisk,
  FOG_MULTIPLIER_BY_LEVEL,
  getJourneyCycleId,
} from "./risk-engine";
import { createSeedState, getSeedScheduleMap } from "./sample-routes";
import type {
  AlertDispatchRecord,
  AuditEvent,
  BackendMode,
  CreateTripInput,
  ExecutionTrace,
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
  scenarioAnchoredAt: string;
  lastPolledAt: string;
}

declare global {
  var __foglineMemoryStore: MemoryStoreState | undefined;
}

const SCENARIO_ANCHOR_ID = "config#scenario-anchor";

function getMemoryStore(): MemoryStoreState {
  if (!globalThis.__foglineMemoryStore) {
    const anchorDate = new Date();
    const seeded = createSeedState(anchorDate);
    globalThis.__foglineMemoryStore = {
      trips: seeded.trips,
      alertLog: seeded.alertLog,
      scenarioAnchoredAt: anchorDate.toISOString(),
      lastPolledAt: anchorDate.toISOString(),
    };
  }
  return globalThis.__foglineMemoryStore;
}

async function loadOrInitScenarioAnchor(params?: {
  client?: DynamoDBDocumentClient | null;
  tableName?: string | null;
  fallbackNow?: Date;
}): Promise<string> {
  const mem = getMemoryStore();
  const client = params?.client;
  const tableName = params?.tableName;

  if (client && tableName) {
    try {
      const res = await client.send(
        new GetCommand({
          TableName: tableName,
          Key: { id: SCENARIO_ANCHOR_ID },
        })
      );
      if (typeof res.Item?.anchoredAt === "string") {
        mem.scenarioAnchoredAt = res.Item.anchoredAt;
        return res.Item.anchoredAt;
      }

      const initialAnchor = mem.scenarioAnchoredAt || (params?.fallbackNow ?? new Date()).toISOString();
      try {
        await client.send(
          new PutCommand({
            TableName: tableName,
            Item: {
              id: SCENARIO_ANCHOR_ID,
              itemType: "SCENARIO_CONFIG",
              anchoredAt: initialAnchor,
              updatedAt: initialAnchor,
            },
            ConditionExpression: "attribute_not_exists(id)",
          })
        );
        mem.scenarioAnchoredAt = initialAnchor;
        return initialAnchor;
      } catch {
        const retry = await client.send(
          new GetCommand({
            TableName: tableName,
            Key: { id: SCENARIO_ANCHOR_ID },
          })
        );
        if (typeof retry.Item?.anchoredAt === "string") {
          mem.scenarioAnchoredAt = retry.Item.anchoredAt;
          return retry.Item.anchoredAt;
        }
      }
    } catch {
      // Fall back to cached scenarioAnchoredAt if config lookup fails
    }
  }

  return mem.scenarioAnchoredAt;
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

function createCorrelationId(prefix = "evt"): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

/**
 * Keep the 3 canonical demo corridors anchored to today's IST date and verified
 * route metadata without resetting live delay/alert counters stored in DynamoDB.
 */
const SANDBOX_RECIPIENT_PLACEHOLDER = "(configured sandbox SNS recipient)";

function sanitizeEmailField(value: string | undefined): string {
  if (!value) return SANDBOX_RECIPIENT_PLACEHOLDER;
  if (value.includes("@") || value.startsWith("arn:")) {
    return SANDBOX_RECIPIENT_PLACEHOLDER;
  }
  return value;
}

function sanitizeCorridorTag(tag: string): string {
  return tag.startsWith("[Scenario]") ? tag : `[Scenario] ${tag}`;
}

function sanitizeSeatSummary(summary: string): string {
  return summary.includes("(illustrative)")
    ? summary
    : `${summary} (illustrative)`;
}

function sanitizeTripForPublic(trip: TripRecord): TripRecord {
  return {
    ...trip,
    corridorTag: sanitizeCorridorTag(trip.corridorTag),
    alertEmail: SANDBOX_RECIPIENT_PLACEHOLDER,
    lastEvaluatedAt: trip.lastEvaluatedAt ?? trip.updatedAt,
    candidateFallbacks: trip.candidateFallbacks.map((fb) => ({
      ...fb,
      seatClassSummary: sanitizeSeatSummary(fb.seatClassSummary),
    })),
    evaluation: trip.evaluation.selectedFallback
      ? {
          ...trip.evaluation,
          selectedFallback: {
            ...trip.evaluation.selectedFallback,
            seatClassSummary: sanitizeSeatSummary(
              trip.evaluation.selectedFallback.seatClassSummary
            ),
          },
        }
      : trip.evaluation,
  };
}

function sanitizeAlertForPublic(
  alert: AlertDispatchRecord
): AlertDispatchRecord {
  return {
    ...alert,
    recipientEmail: sanitizeEmailField(alert.recipientEmail),
  };
}

function sanitizeTrace(trace: ExecutionTrace): ExecutionTrace {
  return {
    ...trace,
    dynamoDb: {
      ...trace.dynamoDb,
      tableName: trace.dynamoDb.status === "WRITTEN" ? "FoglineTrips" : trace.dynamoDb.tableName,
    },
    lambda: {
      ...trace.lambda,
      functionName: trace.lambda.invoked ? "risk-evaluator" : trace.lambda.functionName,
    },
    sns: {
      ...trace.sns,
      topicArn: trace.sns.topicArn ? "fogline-alerts" : null,
    },
  };
}

function reanchorDemoTrips(
  trips: TripRecord[],
  referenceNow: Date = new Date()
): TripRecord[] {
  const schedules = getSeedScheduleMap(referenceNow);
  return trips.map((trip) => {
    const sched = schedules[trip.id];
    if (!sched) return trip;

    let leg1 = trip.leg1;
    let leg2 = trip.leg2;
    let baselineDelayMin = trip.baselineDelayMin;
    let currentDelayMin = trip.currentDelayMin;
    let candidateFallbacks = trip.candidateFallbacks;
    let timetableType = trip.timetableType;
    let timetableLabel = trip.timetableLabel;

    if (trip.id === "trip-bbs-hwh-ndls") {
      if (leg1.trainNumber === "12802") {
        leg1 = {
          ...leg1,
          trainNumber: "12278",
          trainName: "Puri–HWH Shatabdi Exp",
        };
      }
      timetableType = "ILLUSTRATIVE";
      timetableLabel = "illustrative timetable";
      candidateFallbacks = candidateFallbacks
        .slice(0, 1)
        .map((fb) => ({
          ...fb,
          timetableType: "ILLUSTRATIVE",
          timetableLabel: "illustrative timetable",
        }));
    } else if (trip.id === "trip-hwh-cnb-ndls") {
      if (leg1.trainNumber === "12313") {
        leg1 = {
          ...leg1,
          trainNumber: "12305",
          trainName: "Howrah–NDLS Rajdhani",
        };
      }
      if (leg2.trainNumber === "12003") {
        leg2 = {
          ...leg2,
          trainNumber: "12033",
          trainName: "Kanpur–NDLS Shatabdi Exp",
        };
      }
      timetableType = "VERIFIED_IRCTC";
      timetableLabel = "Overnight 04:45 -> 06:00 Shatabdi";
      if (baselineDelayMin === 45) {
        baselineDelayMin = 30;
        if (currentDelayMin === 45) {
          currentDelayMin = 30;
        }
      }
      candidateFallbacks = [
        {
          trainNumber: "12419",
          trainName: "Gomti Express",
          fromCode: "CNB",
          toCode: "NDLS",
          scheduledDep: sched.fallbacks[0].dep,
          scheduledArr: sched.fallbacks[0].arr,
          platform: "PF-04",
          seatClassSummary: "CC / 2S Available (illustrative)",
          timetableType: "VERIFIED_IRCTC",
          timetableLabel: "CNB 07:36 -> NDLS 15:00",
        },
        {
          trainNumber: "12561",
          trainName: "Swatantrata Senani Exp",
          fromCode: "CNB",
          toCode: "NDLS",
          scheduledDep: sched.fallbacks[1].dep,
          scheduledArr: sched.fallbacks[1].arr,
          platform: "PF-03",
          seatClassSummary: "2A / 3A Available (illustrative)",
          timetableType: "VERIFIED_IRCTC",
          timetableLabel: "CNB 09:40 -> NDLS 15:40",
        },
        {
          trainNumber: "12553",
          trainName: "Vaishali SF Express",
          fromCode: "CNB",
          toCode: "NDLS",
          scheduledDep: sched.fallbacks[2].dep,
          scheduledArr: sched.fallbacks[2].arr,
          platform: "PF-05",
          seatClassSummary: "3A / SL Available (illustrative)",
          timetableType: "VERIFIED_IRCTC",
          timetableLabel: "CNB 23:55 -> NDLS 06:45",
        },
      ];
    } else if (trip.id === "trip-lko-mb-dec") {
      timetableType = "ILLUSTRATIVE";
      timetableLabel = "illustrative timetable";
      candidateFallbacks = [
        {
          trainNumber: "15909",
          trainName: "Avadh Assam Express",
          fromCode: "MB",
          toCode: "DEC",
          scheduledDep: sched.fallbacks[0].dep,
          scheduledArr: sched.fallbacks[0].arr,
          platform: "PF-01",
          seatClassSummary: "2A / 3A / SL Available (illustrative)",
          timetableType: "ILLUSTRATIVE",
          timetableLabel: "illustrative timetable",
        },
        {
          trainNumber: "14311",
          trainName: "Ala Hazrat Express",
          fromCode: "MB",
          toCode: "DEC",
          scheduledDep: sched.fallbacks[1].dep,
          scheduledArr: sched.fallbacks[1].arr,
          platform: "PF-04",
          seatClassSummary: "2A / 3A / SL Available (illustrative)",
          timetableType: "VERIFIED_IRCTC",
          timetableLabel: "MB 08:08 -> DEC 12:23",
        },
      ];
    }

    const prevCycleId = getJourneyCycleId(trip.leg1.scheduledDep);
    const nextCycleId = getJourneyCycleId(sched.leg1Dep);
    const recordedAlertCycleId =
      trip.lastAlertCycleId ?? (trip.lastAlertAt ? prevCycleId : null);
    const cycleChanged =
      prevCycleId !== nextCycleId ||
      (recordedAlertCycleId !== null && recordedAlertCycleId !== nextCycleId);

    const updatedLeg1 = {
      ...leg1,
      scheduledDep: sched.leg1Dep,
      scheduledArr: sched.leg1Arr,
    };
    const updatedLeg2 = {
      ...leg2,
      scheduledDep: sched.leg2Dep,
      scheduledArr: sched.leg2Arr,
    };
    const updatedFallbacks = candidateFallbacks.map((fb, idx) => {
      const fbSched = sched.fallbacks[idx];
      return fbSched
        ? { ...fb, scheduledDep: fbSched.dep, scheduledArr: fbSched.arr }
        : fb;
    });

    const refreshedBase = {
      ...trip,
      timetableType,
      timetableLabel,
      timetableBasis: "approximate",
      baselineDelayMin,
      currentDelayMin,
      lastAlertAt: cycleChanged ? null : trip.lastAlertAt,
      lastAlertDelayMin: cycleChanged ? null : trip.lastAlertDelayMin,
      lastAlertCycleId: cycleChanged ? null : trip.lastAlertCycleId,
      leg1: updatedLeg1,
      leg2: updatedLeg2,
      candidateFallbacks: updatedFallbacks,
    };

    return {
      ...refreshedBase,
      evaluation: evaluateTripRisk(refreshedBase, currentDelayMin),
    };
  });
}

function filterTripRecords(items: Array<Record<string, unknown>>): TripRecord[] {
  return items.filter(
    (item): item is Record<string, unknown> =>
      Boolean(item) &&
      typeof item.id === "string" &&
      !item.id.startsWith("dedupe#") &&
      !item.itemType
  ) as unknown as TripRecord[];
}

function stripTransientFields(trip: TripRecord): TripRecord {
  const copy = { ...trip };
  delete copy.liveWeather;
  return copy;
}

async function enrichTripsWithLiveWeather(
  trips: TripRecord[]
): Promise<TripRecord[]> {
  if (trips.length === 0) return trips;
  const stationCodes = trips.map((t) => t.leg1.toCode);
  const weatherMap = await fetchAllCorridorJunctionWeather(stationCodes);
  return trips.map((trip) => ({
    ...trip,
    liveWeather: weatherMap[trip.leg1.toCode.toUpperCase()],
  }));
}

function hydrateAlertLogFromTrips(
  trips: TripRecord[],
  _currentLog: AlertDispatchRecord[],
  transport: "AWS SNS" | "SIMULATION SNS"
): AlertDispatchRecord[] {
  // Derive alertLog directly from durable TripRecord.sentAlerts / lastSnsMessageId
  // so 13+ EventBridge polls can never evict SNS receipts from the 12-entry auditTrail.
  const reconciled: AlertDispatchRecord[] = [];

  for (const trip of trips) {
    if (trip.alertCount <= 0) continue;

    const tripCycleId = getJourneyCycleId(trip.leg1.scheduledDep);
    let durableForTrip = (trip.sentAlerts ?? [])
      .map((e) =>
        sanitizeAlertForPublic({
          ...e,
          cycleId: e.cycleId ?? tripCycleId,
        })
      )
      .filter((e) => {
        if (e.suppressed) return false;
        if (transport === "AWS SNS") {
          return e.transport === "AWS SNS" && !e.isSeeded;
        }
        return true;
      });

    if (durableForTrip.length > trip.alertCount) {
      durableForTrip = durableForTrip.slice(0, trip.alertCount);
    }

    const resolvedMessageId = trip.lastSnsMessageId;
    const missingCount = Math.max(0, trip.alertCount - durableForTrip.length);
    for (let i = 0; i < missingCount; i += 1) {
      const isSeededEvent = transport !== "AWS SNS" && !resolvedMessageId;
      const decision = resolvedMessageId
        ? {
            shouldAlert: true,
            reason: `Published to Amazon SNS (${resolvedMessageId})`,
            deduplicationKey: `${trip.id}:${tripCycleId}:sns:${resolvedMessageId}:${i}`,
          }
        : {
            shouldAlert: true,
            reason: "Transition into MISS_LIKELY (SNS alert delivered)",
            deduplicationKey: `${trip.id}:${tripCycleId}:sns:${i}`,
          };
      const built = buildSnsAlertPayload({
        trip,
        evaluation: trip.evaluation,
        decision,
        previousStatus: "WATCH",
        transport: isSeededEvent ? "DEMO_SEED" : transport,
        nowIso: trip.lastAlertAt ?? trip.updatedAt,
      });
      built.id = `${built.id}-${i}`;
      built.cycleId = tripCycleId;
      built.recipientEmail = SANDBOX_RECIPIENT_PLACEHOLDER;
      if (isSeededEvent) {
        built.isSeeded = true;
        built.snsMessageId = undefined;
        built.dedupeMethod = "DEMO_SEED · baseline fixture";
      } else {
        built.isSeeded = false;
        built.suppressed = false;
        built.snsMessageId = resolvedMessageId;
        built.dedupeMethod = "DynamoDB conditional lock (acquired)";
      }
      durableForTrip.push(built);
    }

    reconciled.push(...durableForTrip);
  }

  return reconciled
    .sort((a, b) => b.dispatchedAt.localeCompare(a.dispatchedAt))
    .slice(0, 100);
}

export async function enforceRouteRateLimit(params: {
  headers: Headers;
  uiToken?: string | null;
  routeGroup?: "ui-action" | "webhook";
  limitPerMinute?: number;
}): Promise<{
  allowed: boolean;
  retryAfterSec: number;
  limit: number;
  remaining: number;
}> {
  const aws = resolveAwsConfig();
  const bucketKey = extractClientRateBucketKey({
    forwardedFor: params.headers.get("x-forwarded-for"),
    uiToken: params.uiToken,
    routeGroup: params.routeGroup ?? "ui-action",
  });
  const dynamoClient =
    aws.tableName && hasUsableAwsCredentials()
      ? createDocClient(aws.region)
      : null;

  return checkMutatingRateLimit({
    bucketKey,
    limitPerMinute: params.limitPerMinute ?? 8,
    dynamoClient,
    tableName: aws.tableName,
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

    // Reset restores baseline delay and clears dedupe state without deleting sent-alert history.
    const updatedTrip: TripRecord = {
      ...trip,
      currentDelayMin: nextDelayMin,
      lastAlertAt: null,
      lastAlertDelayMin: null,
      lastAlertCycleId: null,
      evaluation,
      auditTrail: [resetAudit, ...trip.auditTrail].slice(0, 12),
      lastEvaluatedAt: nowIso,
      updatedAt: nowIso,
    };
    return { updatedTrip, alertEntry: null };
  }

  const cycleId = getJourneyCycleId(trip.leg1.scheduledDep);
  const decision = evaluateAlertDeduplication({
    tripId: trip.id,
    previousStatus,
    nextStatus: evaluation.status,
    currentDelayMin: nextDelayMin,
    lastAlertDelayMin: trip.lastAlertDelayMin,
    lastAlertAt: trip.lastAlertAt,
    lastAlertCycleId: trip.lastAlertCycleId,
    leg1ScheduledDep: trip.leg1.scheduledDep,
    cycleId,
    previousProjectedLeg1Arr: trip.evaluation.projectedLeg1Arr,
    projectedLeg1Arr: evaluation.projectedLeg1Arr,
    nowIso,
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
    lastAlertCycleId: decision.shouldAlert ? cycleId : trip.lastAlertCycleId,
    alertCount: decision.shouldAlert ? trip.alertCount + 1 : trip.alertCount,
    evaluation,
    auditTrail: [...newEvents, ...trip.auditTrail].slice(0, 12),
    lastEvaluatedAt: nowIso,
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
      seatClassSummary: "2A / 3A Available (illustrative)",
    },
    {
      trainNumber: `${Number.parseInt(input.leg2TrainNumber, 10) + 28 || 12920}`,
      trainName: `${input.transferCode}–${input.toCode} Overnight Express`,
      fromCode: input.transferCode.toUpperCase(),
      toCode: input.toCode.toUpperCase(),
      scheduledDep: new Date(baseDep + 165 * 60_000).toISOString(),
      scheduledArr: new Date(baseDep + 165 * 60_000 + durationMs).toISOString(),
      platform: "PF-06",
      seatClassSummary: "3A / SL Available (illustrative)",
    },
  ];
}

export function getHealthStatus(): {
  status: "ok";
  mode: BackendMode;
  region: string;
  timestamp: string;
} {
  const aws = resolveAwsConfig();
  const isAwsLive = Boolean(aws.tableName && hasUsableAwsCredentials());
  return {
    status: "ok",
    mode: isAwsLive ? "AWS LIVE" : "SIMULATION FALLBACK",
    region: aws.region,
    timestamp: new Date().toISOString(),
  };
}

export async function getStoreSnapshot(): Promise<StoreSnapshot> {
  const aws = resolveAwsConfig();
  const mem = getMemoryStore();
  const hasCredentials = hasUsableAwsCredentials();
  const now = new Date();
  const nowIso = now.toISOString();

  if (aws.tableName && hasCredentials) {
    try {
      const client = createDocClient(aws.region);
      const anchorIso = await loadOrInitScenarioAnchor({
        client,
        tableName: aws.tableName,
        fallbackNow: now,
      });
      const anchorDate = new Date(anchorIso);
      const scan = await client.send(
        new ScanCommand({
          TableName: aws.tableName,
          FilterExpression: "attribute_not_exists(itemType)",
        })
      );
      let items = filterTripRecords(
        (scan.Items ?? []) as Array<Record<string, unknown>>
      );

      if (items.length === 0) {
        // Seed initial 3 corridors into DynamoDB on first boot using the persisted anchor
        const seeded = createSeedState(anchorDate);
        for (const item of seeded.trips) {
          await client.send(
            new PutCommand({ TableName: aws.tableName, Item: item })
          );
        }
        items = seeded.trips;
      }

      const normalizedTrips = await enrichTripsWithLiveWeather(
        reanchorDemoTrips(items, anchorDate)
      );
      const publicTrips = sortTripsByPriority(
        normalizedTrips.map(sanitizeTripForPublic)
      );
      const alertLog = hydrateAlertLogFromTrips(
        publicTrips,
        mem.alertLog,
        "AWS SNS"
      );

      return {
        mode: "AWS LIVE",
        region: aws.region,
        count: publicTrips.length,
        trips: publicTrips,
        alertLog,
        scenarioAnchoredAt: anchorIso,
        lastPolledAt: nowIso,
        serviceHealth: {
          storage: true,
          evaluator: Boolean(aws.lambdaName),
          alerts: Boolean(aws.topicArn),
          scheduler: true,
        },
      };
    } catch (error) {
      console.warn(
        "[fogline/store] DynamoDB unavailable, falling back to SIMULATION FALLBACK:",
        error instanceof Error ? error.message : String(error)
      );
    }
  }

  const memAnchorIso = await loadOrInitScenarioAnchor({ fallbackNow: now });
  const normalizedMemTrips = await enrichTripsWithLiveWeather(
    reanchorDemoTrips(mem.trips, new Date(memAnchorIso))
  );
  const publicMemTrips = sortTripsByPriority(
    normalizedMemTrips.map(sanitizeTripForPublic)
  );
  const memAlertLog = hydrateAlertLogFromTrips(
    publicMemTrips,
    mem.alertLog,
    "SIMULATION SNS"
  );

  return {
    mode: "SIMULATION FALLBACK",
    region: aws.region,
    count: publicMemTrips.length,
    trips: publicMemTrips,
    alertLog: memAlertLog,
    scenarioAnchoredAt: memAnchorIso,
    lastPolledAt: mem.lastPolledAt,
    serviceHealth: {
      storage: false,
      evaluator: false,
      alerts: false,
      scheduler: false,
    },
  };
}

export async function createTrip(input: CreateTripInput): Promise<{
  trip: TripRecord;
  mode: BackendMode;
  alertEntry: AlertDispatchRecord | null;
  executionTrace: ExecutionTrace;
  publishCapReached?: boolean;
  resetAt?: string;
  retryAfterSec?: number;
}> {
  const aws = resolveAwsConfig();
  const mem = getMemoryStore();
  const nowIso = new Date().toISOString();
  const eventId = createCorrelationId("evt-create");
  const evalStart = performance.now();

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
    corridorTag: `[Scenario] ${fogLevel} WINTER FOG CORRIDOR`,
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
    timetableBasis: "approximate",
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
    lastEvaluatedAt: nowIso,
    updatedAt: nowIso,
  };

  let alertEntry: AlertDispatchRecord | null = null;
  let mode: BackendMode = "SIMULATION FALLBACK";

  if (evaluation.status === "MISS_LIKELY") {
    const cycleId = getJourneyCycleId(trip.leg1.scheduledDep);
    const decision = evaluateAlertDeduplication({
      tripId: trip.id,
      previousStatus: "WATCH",
      nextStatus: "MISS_LIKELY",
      currentDelayMin: initialDelayMin,
      lastAlertDelayMin: null,
      lastAlertAt: null,
      leg1ScheduledDep: trip.leg1.scheduledDep,
      cycleId,
      projectedLeg1Arr: evaluation.projectedLeg1Arr,
      nowIso,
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
      lastAlertCycleId: cycleId,
      alertCount: 1,
    };
    mem.alertLog = [alertEntry, ...mem.alertLog].slice(0, 50);
  }

  let ddbWritten = false;
  let snsMessageId: string | undefined;
  let publishCapReached = false;
  let capResetAt: string | undefined;
  let capRetryAfterSec: number | undefined;

  if (aws.tableName && hasUsableAwsCredentials()) {
    try {
      const client = createDocClient(aws.region);
      if (alertEntry && !alertEntry.suppressed && aws.topicArn) {
        const capRes = await acquireDynamoDbSnsPublishCap({
          client,
          tableName: aws.tableName,
          nowIso,
        });
        if (!capRes.allowed) {
          publishCapReached = true;
          capResetAt = capRes.resetAt;
          capRetryAfterSec = capRes.retryAfterSec;
          alertEntry.suppressed = true;
          alertEntry.reason = capRes.capStatus;
          alertEntry.dedupeMethod = capRes.capStatus;
          trip = {
            ...trip,
            lastAlertAt: null,
            lastAlertDelayMin: null,
            alertCount: 0,
            sentAlerts: [],
          };
        } else {
          const sns = new SNSClient({ region: aws.region });
          const snsRes = await sns.send(
            new PublishCommand({
              TopicArn: aws.topicArn,
              Subject: alertEntry.subject.slice(0, 100),
              Message: alertEntry.bodyPreview,
            })
          );
          snsMessageId = snsRes.MessageId;
          alertEntry.snsMessageId = snsRes.MessageId;
          alertEntry.dedupeMethod = "DynamoDB conditional lock (acquired)";
          trip = {
            ...trip,
            lastSnsMessageId: snsRes.MessageId,
            sentAlerts: [sanitizeAlertForPublic(alertEntry)],
          };
        }
      }
      await client.send(
        new PutCommand({ TableName: aws.tableName, Item: stripTransientFields(trip) })
      );
      ddbWritten = true;
      mode = "AWS LIVE";
    } catch (error) {
      console.warn(
        "[fogline/store] AWS createTrip failed, storing in memory:",
        error instanceof Error ? error.message : String(error)
      );
    }
  }

  if (alertEntry && !alertEntry.suppressed && !alertEntry.snsMessageId) {
    const capRes = await acquireDynamoDbSnsPublishCap({ nowIso });
    if (!capRes.allowed) {
      publishCapReached = true;
      capResetAt = capRes.resetAt;
      capRetryAfterSec = capRes.retryAfterSec;
      alertEntry.suppressed = true;
      alertEntry.reason = capRes.capStatus;
      trip = {
        ...trip,
        lastAlertAt: null,
        lastAlertDelayMin: null,
        alertCount: 0,
        sentAlerts: [],
      };
    } else {
      snsMessageId = `sim-msg-${Date.now().toString(36)}`;
      alertEntry.snsMessageId = snsMessageId;
      trip = {
        ...trip,
        lastSnsMessageId: snsMessageId,
        sentAlerts: [sanitizeAlertForPublic(alertEntry)],
      };
    }
  }

  mem.trips = [trip, ...mem.trips];
  mem.lastPolledAt = nowIso;

  const executionTrace: ExecutionTrace = {
    eventId,
    operation: "CREATE_TRIP",
    mode,
    region: aws.region,
    timestamp: nowIso,
    tripId: trip.id,
    corridorLabel: trip.corridorLabel,
    dynamoDb: {
      tableName: aws.tableName ?? "FoglineTrips (in-memory)",
      status: ddbWritten ? "WRITTEN" : "SIMULATED",
      timestamp: nowIso,
    },
    lambda: {
      functionName: aws.lambdaName ?? "risk-evaluator (local)",
      invoked: false,
      durationMs: Math.max(1, Math.round(performance.now() - evalStart)),
    },
    sns: {
      topicArn: aws.topicArn,
      status: alertEntry
        ? alertEntry.suppressed
          ? "DEDUPLICATED"
          : "SENT"
        : "NOT_TRIGGERED",
      messageId: snsMessageId,
      deduplicationReason: alertEntry?.reason,
    },
  };

  return {
    trip: sanitizeTripForPublic(trip),
    mode,
    alertEntry: alertEntry ? sanitizeAlertForPublic(alertEntry) : null,
    executionTrace: sanitizeTrace(executionTrace),
    publishCapReached,
    resetAt: capResetAt,
    retryAfterSec: capRetryAfterSec,
  };
}

export async function simulateTripDelay(params: {
  tripId: string;
  deltaMin?: number;
  reset?: boolean;
}): Promise<{
  trip: TripRecord;
  alertEntry: AlertDispatchRecord | null;
  mode: BackendMode;
  executionTrace: ExecutionTrace;
  publishCapReached?: boolean;
  resetAt?: string;
  retryAfterSec?: number;
}> {
  const aws = resolveAwsConfig();
  const mem = getMemoryStore();
  const now = new Date();
  const nowIso = now.toISOString();
  const eventId = createCorrelationId(params.reset ? "evt-reset" : "evt-sim");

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
        const anchorIso = await loadOrInitScenarioAnchor({
          client,
          tableName: aws.tableName,
          fallbackNow: now,
        });
        [existingTrip] = reanchorDemoTrips([existingTrip], new Date(anchorIso));

        let lambdaInvoked = false;
        let lambdaStatusCode: number | undefined;
        const lambdaStart = performance.now();

        // Invoke deployed risk-evaluator Lambda when configured
        if (aws.lambdaName && !params.reset) {
          try {
            const lambda = new LambdaClient({ region: aws.region });
            const lambdaRes = await lambda.send(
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
            lambdaInvoked = true;
            lambdaStatusCode = lambdaRes.StatusCode ?? 200;
          } catch (lambdaErr) {
            console.warn(
              "[fogline/store] Lambda invoke fallback to direct DDB+SNS:",
              lambdaErr instanceof Error ? lambdaErr.message : String(lambdaErr)
            );
          }
        }
        const lambdaDurationMs = Math.max(
          1,
          Math.round(performance.now() - lambdaStart)
        );

        const { updatedTrip, alertEntry } = applySimulationToTrip(
          existingTrip,
          params,
          "AWS SNS",
          nowIso
        );

        let snsMessageId: string | undefined;
        let dedupeLockStatus: string | undefined;
        let publishCapReached = false;
        let capResetAt: string | undefined;
        let capRetryAfterSec: number | undefined;

        if (params.reset) {
          await releaseDynamoDbDedupeLock({
            client,
            tableName: aws.tableName,
            tripId: existingTrip.id,
            cycleId: getJourneyCycleId(existingTrip.leg1.scheduledDep),
            delayMin: existingTrip.lastAlertDelayMin,
            nowIso,
          });
          dedupeLockStatus = "Cooldown lock cleared on reset";
        } else if (alertEntry) {
          if (!alertEntry.suppressed) {
            const lockRes = await acquireDynamoDbDedupeLock({
              client,
              tableName: aws.tableName,
              tripId: updatedTrip.id,
              cycleId: getJourneyCycleId(updatedTrip.leg1.scheduledDep),
              currentDelayMin: updatedTrip.currentDelayMin,
              dedupeKey: alertEntry.deduplicationKey,
              nowIso,
            });
            dedupeLockStatus = lockRes.lockStatus;
            alertEntry.dedupeMethod = lockRes.lockStatus;

            if (lockRes.acquired && aws.topicArn) {
              const capRes = await acquireDynamoDbSnsPublishCap({
                client,
                tableName: aws.tableName,
                nowIso,
              });
              if (!capRes.allowed) {
                publishCapReached = true;
                capResetAt = capRes.resetAt;
                capRetryAfterSec = capRes.retryAfterSec;
                alertEntry.suppressed = true;
                alertEntry.reason = capRes.capStatus;
                alertEntry.dedupeMethod = capRes.capStatus;
                dedupeLockStatus = capRes.capStatus;
                updatedTrip.alertCount = existingTrip.alertCount;
                updatedTrip.lastAlertAt = existingTrip.lastAlertAt;
                updatedTrip.lastAlertDelayMin = existingTrip.lastAlertDelayMin;
                updatedTrip.sentAlerts = existingTrip.sentAlerts;
                if (updatedTrip.auditTrail[0]?.source === "SNS") {
                  updatedTrip.auditTrail[0] = {
                    ...updatedTrip.auditTrail[0],
                    action: "Alert Blocked by Hourly Cap",
                    detail: capRes.capStatus,
                    status: "SUPPRESSED",
                  };
                }
              } else {
                const sns = new SNSClient({ region: aws.region });
                const snsRes = await sns.send(
                  new PublishCommand({
                    TopicArn: aws.topicArn,
                    Subject: alertEntry.subject.slice(0, 100),
                    Message: alertEntry.bodyPreview,
                  })
                );
                snsMessageId = snsRes.MessageId;
                alertEntry.snsMessageId = snsRes.MessageId;
                if (snsRes.MessageId) {
                  updatedTrip.lastSnsMessageId = snsRes.MessageId;
                  updatedTrip.sentAlerts = [
                    sanitizeAlertForPublic(alertEntry),
                    ...(existingTrip.sentAlerts ?? []),
                  ].slice(0, 50);
                  if (updatedTrip.auditTrail[0]?.source === "SNS") {
                    updatedTrip.auditTrail[0] = {
                      ...updatedTrip.auditTrail[0],
                      detail: `${updatedTrip.auditTrail[0].detail} | ${lockRes.lockStatus} | MessageId: ${snsRes.MessageId}`,
                    };
                  }
                }
              }
            } else if (!lockRes.acquired) {
              alertEntry.suppressed = true;
              alertEntry.reason =
                "DEDUPLICATED — ConditionalCheckFailedException (DynamoDB lock active)";
              updatedTrip.alertCount = existingTrip.alertCount;
              updatedTrip.lastAlertAt = existingTrip.lastAlertAt;
              updatedTrip.lastAlertDelayMin = existingTrip.lastAlertDelayMin;
              if (updatedTrip.auditTrail[0]?.source === "SNS") {
                updatedTrip.auditTrail[0] = {
                  ...updatedTrip.auditTrail[0],
                  action: "Alert Deduplicated (DynamoDB Lock)",
                  detail: alertEntry.reason,
                  status: "SUPPRESSED",
                };
              }
            }
          } else {
            dedupeLockStatus = "DEDUPLICATED — cooldown active";
            alertEntry.dedupeMethod = dedupeLockStatus;
          }
        }

        const ddbTimestamp = new Date().toISOString();
        await client.send(
          new PutCommand({
            TableName: aws.tableName,
            Item: stripTransientFields(updatedTrip),
          })
        );

        if (alertEntry && !alertEntry.suppressed) {
          mem.alertLog = [alertEntry, ...mem.alertLog].slice(0, 25);
        }
        mem.trips = mem.trips.map((t) =>
          t.id === updatedTrip.id ? updatedTrip : t
        );
        mem.lastPolledAt = nowIso;

        const executionTrace: ExecutionTrace = {
          eventId,
          operation: params.reset ? "RESET" : "SIMULATE",
          mode: "AWS LIVE",
          region: aws.region,
          timestamp: ddbTimestamp,
          tripId: updatedTrip.id,
          corridorLabel: updatedTrip.corridorLabel,
          dynamoDb: {
            tableName: aws.tableName,
            status: "WRITTEN",
            timestamp: ddbTimestamp,
            dedupeLockStatus,
          },
          lambda: {
            functionName: aws.lambdaName ?? "risk-evaluator",
            invoked: lambdaInvoked,
            durationMs: lambdaDurationMs,
            statusCode: lambdaStatusCode,
          },
          sns: {
            topicArn: aws.topicArn,
            status: alertEntry
              ? alertEntry.suppressed
                ? "DEDUPLICATED"
                : "SENT"
              : "NOT_TRIGGERED",
            messageId: snsMessageId,
            deduplicationReason: alertEntry?.reason,
            dedupeMethod: alertEntry?.dedupeMethod ?? dedupeLockStatus,
          },
        };

        return {
          trip: sanitizeTripForPublic(updatedTrip),
          alertEntry: alertEntry ? sanitizeAlertForPublic(alertEntry) : null,
          mode: "AWS LIVE",
          executionTrace: sanitizeTrace(executionTrace),
          publishCapReached,
          resetAt: capResetAt,
          retryAfterSec: capRetryAfterSec,
        };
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
  const memAnchorIso = await loadOrInitScenarioAnchor({ fallbackNow: now });
  const [reanchoredTarget] = reanchorDemoTrips([target], new Date(memAnchorIso));
  const simStart = performance.now();

  const { updatedTrip, alertEntry } = applySimulationToTrip(
    reanchoredTarget,
    params,
    "SIMULATION SNS",
    nowIso
  );

  let snsMessageId: string | undefined;
  let publishCapReached = false;
  let capResetAt: string | undefined;
  let capRetryAfterSec: number | undefined;
  if (alertEntry && !alertEntry.suppressed) {
    const capRes = await acquireDynamoDbSnsPublishCap({ nowIso });
    if (!capRes.allowed) {
      publishCapReached = true;
      capResetAt = capRes.resetAt;
      capRetryAfterSec = capRes.retryAfterSec;
      alertEntry.suppressed = true;
      alertEntry.reason = capRes.capStatus;
      alertEntry.dedupeMethod = capRes.capStatus;
      updatedTrip.alertCount = reanchoredTarget.alertCount;
      updatedTrip.lastAlertAt = reanchoredTarget.lastAlertAt;
      updatedTrip.lastAlertDelayMin = reanchoredTarget.lastAlertDelayMin;
      updatedTrip.lastAlertCycleId = reanchoredTarget.lastAlertCycleId;
      updatedTrip.sentAlerts = reanchoredTarget.sentAlerts;
      if (updatedTrip.auditTrail[0]?.source === "SNS") {
        updatedTrip.auditTrail[0] = {
          ...updatedTrip.auditTrail[0],
          action: "Alert Blocked by Hourly Cap",
          detail: capRes.capStatus,
          status: "SUPPRESSED",
        };
      }
    } else {
      snsMessageId = `sim-msg-${Date.now().toString(36)}`;
      alertEntry.snsMessageId = snsMessageId;
      updatedTrip.lastSnsMessageId = snsMessageId;
      updatedTrip.sentAlerts = [
        sanitizeAlertForPublic(alertEntry),
        ...(reanchoredTarget.sentAlerts ?? []),
      ].slice(0, 50);
    }
  }

  mem.trips = mem.trips.map((t) => (t.id === updatedTrip.id ? updatedTrip : t));
  if (alertEntry && !alertEntry.suppressed) {
    mem.alertLog = [alertEntry, ...mem.alertLog].slice(0, 100);
  }
  mem.lastPolledAt = nowIso;

  const executionTrace: ExecutionTrace = {
    eventId,
    operation: params.reset ? "RESET" : "SIMULATE",
    mode: "SIMULATION FALLBACK",
    region: aws.region,
    timestamp: nowIso,
    tripId: updatedTrip.id,
    corridorLabel: updatedTrip.corridorLabel,
    dynamoDb: {
      tableName: "FoglineTrips (in-memory)",
      status: "SIMULATED",
      timestamp: nowIso,
    },
    lambda: {
      functionName: "risk-evaluator (local)",
      invoked: false,
      durationMs: Math.max(1, Math.round(performance.now() - simStart)),
    },
    sns: {
      topicArn: aws.topicArn,
      status: alertEntry
        ? alertEntry.suppressed
          ? "DEDUPLICATED"
          : "SENT"
        : "NOT_TRIGGERED",
      messageId: snsMessageId,
      deduplicationReason: alertEntry?.reason,
    },
  };

  return {
    trip: sanitizeTripForPublic(updatedTrip),
    alertEntry: alertEntry ? sanitizeAlertForPublic(alertEntry) : null,
    mode: "SIMULATION FALLBACK",
    executionTrace: sanitizeTrace(executionTrace),
    publishCapReached,
    resetAt: capResetAt,
    retryAfterSec: capRetryAfterSec,
  };
}

export async function pollAllViaEventBridge(): Promise<{
  snapshot: StoreSnapshot;
  polledCount: number;
  suppressedCount: number;
  executionTrace: ExecutionTrace;
}> {
  const aws = resolveAwsConfig();
  const mem = getMemoryStore();
  const now = new Date();
  const nowIso = now.toISOString();
  const eventId = createCorrelationId("evt-eb");

  function applyPollAudit(
    trip: TripRecord,
    transport: "AWS SNS" | "SIMULATION SNS"
  ): {
    updated: TripRecord;
    freshAlert: AlertDispatchRecord | null;
    suppressedAlert: AlertDispatchRecord | null;
  } {
    const cycleId = getJourneyCycleId(trip.leg1.scheduledDep);
    const evaluation = evaluateTripRisk(trip, trip.currentDelayMin);
    const decision = evaluateAlertDeduplication({
      tripId: trip.id,
      previousStatus: trip.evaluation.status,
      nextStatus: evaluation.status,
      currentDelayMin: trip.currentDelayMin,
      lastAlertDelayMin: trip.lastAlertDelayMin,
      lastAlertAt: trip.lastAlertAt,
      lastAlertCycleId: trip.lastAlertCycleId,
      leg1ScheduledDep: trip.leg1.scheduledDep,
      cycleId,
      projectedLeg1Arr: evaluation.projectedLeg1Arr,
      nowIso,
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

    let freshAlert: AlertDispatchRecord | null = null;
    let suppressedAlert: AlertDispatchRecord | null = null;
    if (evaluation.status === "MISS_LIKELY" && decision.shouldAlert) {
      freshAlert = buildSnsAlertPayload({
        trip,
        evaluation,
        decision,
        previousStatus: trip.evaluation.status,
        transport,
        nowIso,
      });
      events.unshift({
        id: `evt-sns-poll-${trip.id}-${Date.now() + 1}`,
        timestamp: nowIso,
        source: "SNS",
        action: "Published fogline-alerts",
        detail: decision.reason,
        status: "ALERT",
      });
    } else if (evaluation.status === "MISS_LIKELY" && !decision.shouldAlert) {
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
        lastEvaluatedAt: nowIso,
        updatedAt: nowIso,
      },
      freshAlert,
      suppressedAlert,
    };
  }

  let suppressedCount = 0;
  let publishedCount = 0;
  let lastPollMessageId: string | undefined;

  if (aws.tableName && hasUsableAwsCredentials()) {
    try {
      let lambdaInvoked = false;
      let lambdaStatusCode: number | undefined;
      const lambdaStart = performance.now();

      if (aws.lambdaName) {
        const lambda = new LambdaClient({ region: aws.region });
        const lambdaRes = await lambda.send(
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
        lambdaInvoked = true;
        lambdaStatusCode = lambdaRes.StatusCode ?? 200;
      }
      const lambdaDurationMs = Math.max(
        1,
        Math.round(performance.now() - lambdaStart)
      );

      const client = createDocClient(aws.region);
      const anchorIso = await loadOrInitScenarioAnchor({
        client,
        tableName: aws.tableName,
        fallbackNow: now,
      });
      const scan = await client.send(
        new ScanCommand({
          TableName: aws.tableName,
          FilterExpression: "attribute_not_exists(itemType)",
        })
      );
      const items = reanchorDemoTrips(
        filterTripRecords(
          (scan.Items ?? []) as Array<Record<string, unknown>>
        ),
        new Date(anchorIso)
      );
      const updatedItems: TripRecord[] = [];
      let dedupeMethodSummary: string | undefined;

      for (const item of items) {
        const { updated, freshAlert, suppressedAlert } = applyPollAudit(
          item,
          "AWS SNS"
        );
        const cycleId = getJourneyCycleId(item.leg1.scheduledDep);

        if (freshAlert) {
          const lockRes = await acquireDynamoDbDedupeLock({
            client,
            tableName: aws.tableName,
            tripId: item.id,
            cycleId,
            currentDelayMin: item.currentDelayMin,
            dedupeKey: freshAlert.deduplicationKey,
            nowIso,
          });
          freshAlert.dedupeMethod = lockRes.lockStatus;
          dedupeMethodSummary = lockRes.lockStatus;

          if (lockRes.acquired && aws.topicArn) {
            const capRes = await acquireDynamoDbSnsPublishCap({
              client,
              tableName: aws.tableName,
              nowIso,
            });
            if (!capRes.allowed) {
              freshAlert.suppressed = true;
              freshAlert.reason = capRes.capStatus;
              freshAlert.dedupeMethod = capRes.capStatus;
              dedupeMethodSummary = capRes.capStatus;
              suppressedCount += 1;
              if (updated.auditTrail[0]?.source === "SNS") {
                updated.auditTrail[0] = {
                  ...updated.auditTrail[0],
                  action: "Alert Blocked by Hourly Cap",
                  detail: capRes.capStatus,
                  status: "SUPPRESSED",
                };
              }
            } else {
              const sns = new SNSClient({ region: aws.region });
              const snsRes = await sns.send(
                new PublishCommand({
                  TopicArn: aws.topicArn,
                  Subject: freshAlert.subject.slice(0, 100),
                  Message: freshAlert.bodyPreview,
                })
              );
              freshAlert.snsMessageId = snsRes.MessageId;
              lastPollMessageId = snsRes.MessageId;
              publishedCount += 1;
              updated.lastAlertAt = nowIso;
              updated.lastAlertDelayMin = updated.currentDelayMin;
              updated.lastAlertCycleId = cycleId;
              updated.alertCount = item.alertCount + 1;
              if (snsRes.MessageId) {
                updated.lastSnsMessageId = snsRes.MessageId;
                updated.sentAlerts = [
                  sanitizeAlertForPublic(freshAlert),
                  ...(item.sentAlerts ?? []),
                ].slice(0, 50);
                if (updated.auditTrail[0]?.source === "SNS") {
                  updated.auditTrail[0] = {
                    ...updated.auditTrail[0],
                    detail: `${updated.auditTrail[0].detail} | ${lockRes.lockStatus} | MessageId: ${snsRes.MessageId}`,
                  };
                }
              }
              mem.alertLog = [freshAlert, ...mem.alertLog].slice(0, 100);
            }
          } else if (!lockRes.acquired) {
            freshAlert.suppressed = true;
            freshAlert.reason =
              "DEDUPLICATED — ConditionalCheckFailedException (DynamoDB lock active)";
            suppressedCount += 1;
            if (updated.auditTrail[0]?.source === "SNS") {
              updated.auditTrail[0] = {
                ...updated.auditTrail[0],
                action: "Alert Deduplicated (DynamoDB Lock)",
                detail: freshAlert.reason,
                status: "SUPPRESSED",
              };
            }
          }
        } else if (suppressedAlert) {
          const lockCheck = await acquireDynamoDbDedupeLock({
            client,
            tableName: aws.tableName,
            tripId: item.id,
            cycleId,
            currentDelayMin: item.currentDelayMin,
            dedupeKey: suppressedAlert.deduplicationKey,
            nowIso,
          });
          suppressedAlert.dedupeMethod = !lockCheck.acquired
            ? lockCheck.lockStatus
            : "DEDUPLICATED — cooldown active";
          dedupeMethodSummary = suppressedAlert.dedupeMethod;
          if (!lockCheck.acquired && updated.auditTrail[0]?.source === "SNS") {
            updated.auditTrail[0] = {
              ...updated.auditTrail[0],
              detail: `${updated.auditTrail[0].detail} | ${lockCheck.lockStatus}`,
            };
          }
        }
        await client.send(
          new PutCommand({
            TableName: aws.tableName,
            Item: stripTransientFields(updated),
          })
        );
        updatedItems.push(updated);
        if (suppressedAlert) {
          suppressedCount += 1;
        }
      }

      const enrichedItems = await enrichTripsWithLiveWeather(updatedItems);
      const ddbTimestamp = new Date().toISOString();
      mem.trips = enrichedItems;
      mem.lastPolledAt = nowIso;

      const executionTrace: ExecutionTrace = {
        eventId,
        operation: "EVENTBRIDGE_POLL",
        mode: "AWS LIVE",
        region: aws.region,
        timestamp: ddbTimestamp,
        corridorLabel: `${enrichedItems.length} corridors scanned`,
        dynamoDb: {
          tableName: aws.tableName,
          status: "WRITTEN",
          timestamp: ddbTimestamp,
          dedupeLockStatus: dedupeMethodSummary,
        },
        lambda: {
          functionName: aws.lambdaName ?? "risk-evaluator",
          invoked: lambdaInvoked,
          durationMs: lambdaDurationMs,
          statusCode: lambdaStatusCode,
        },
        sns: {
          topicArn: aws.topicArn,
          status:
            publishedCount > 0
              ? "SENT"
              : suppressedCount > 0
                ? "DEDUPLICATED"
                : "NOT_TRIGGERED",
          messageId: lastPollMessageId,
          deduplicationReason:
            publishedCount > 0
              ? `Published ${publishedCount} alert(s) on poll`
              : suppressedCount > 0
                ? `Suppressed ${suppressedCount} duplicate alert(s) — cooldown active`
                : "No new MISS_LIKELY transitions",
          dedupeMethod: dedupeMethodSummary,
        },
      };

      const publicLiveTrips = sortTripsByPriority(
        enrichedItems.map(sanitizeTripForPublic)
      );
      const reconciledLiveLog = hydrateAlertLogFromTrips(
        publicLiveTrips,
        mem.alertLog,
        "AWS SNS"
      );

      return {
        snapshot: {
          mode: "AWS LIVE",
          region: aws.region,
          count: publicLiveTrips.length,
          trips: publicLiveTrips,
          alertLog: reconciledLiveLog,
          scenarioAnchoredAt: anchorIso,
          lastPolledAt: nowIso,
          serviceHealth: {
            storage: true,
            evaluator: Boolean(aws.lambdaName),
            alerts: Boolean(aws.topicArn),
            scheduler: true,
          },
        },
        polledCount: enrichedItems.length,
        suppressedCount,
        executionTrace: sanitizeTrace(executionTrace),
      };
    } catch (error) {
      console.warn(
        "[fogline/store] AWS EventBridge poll fallback to simulation:",
        error instanceof Error ? error.message : String(error)
      );
    }
  }

  const memAnchorIso = await loadOrInitScenarioAnchor({ fallbackNow: now });
  const pollStart = performance.now();
  const updatedTrips: TripRecord[] = [];
  for (const trip of reanchorDemoTrips(mem.trips, new Date(memAnchorIso))) {
    const { updated, freshAlert, suppressedAlert } = applyPollAudit(
      trip,
      "SIMULATION SNS"
    );
    const cycleId = getJourneyCycleId(trip.leg1.scheduledDep);

    if (freshAlert) {
      const capRes = await acquireDynamoDbSnsPublishCap({ nowIso });
      if (!capRes.allowed) {
        freshAlert.suppressed = true;
        freshAlert.reason = capRes.capStatus;
        freshAlert.dedupeMethod = capRes.capStatus;
        suppressedCount += 1;
        if (updated.auditTrail[0]?.source === "SNS") {
          updated.auditTrail[0] = {
            ...updated.auditTrail[0],
            action: "Alert Blocked by Hourly Cap",
            detail: capRes.capStatus,
            status: "SUPPRESSED",
          };
        }
      } else {
        const msgId = `sim-msg-${Date.now().toString(36)}-${publishedCount}`;
        freshAlert.snsMessageId = msgId;
        lastPollMessageId = msgId;
        publishedCount += 1;
        updated.lastAlertAt = nowIso;
        updated.lastAlertDelayMin = updated.currentDelayMin;
        updated.lastAlertCycleId = cycleId;
        updated.lastSnsMessageId = msgId;
        updated.alertCount = trip.alertCount + 1;
        updated.sentAlerts = [
          sanitizeAlertForPublic(freshAlert),
          ...(trip.sentAlerts ?? []),
        ].slice(0, 50);
        mem.alertLog = [freshAlert, ...mem.alertLog].slice(0, 100);
      }
    }

    updatedTrips.push(updated);
    if (suppressedAlert) {
      suppressedCount += 1;
    }
  }

  const enrichedMemPollTrips = await enrichTripsWithLiveWeather(updatedTrips);
  mem.trips = enrichedMemPollTrips;
  mem.lastPolledAt = nowIso;
  const publicSimTrips = sortTripsByPriority(
    enrichedMemPollTrips.map(sanitizeTripForPublic)
  );
  const reconciledSimLog = hydrateAlertLogFromTrips(
    publicSimTrips,
    mem.alertLog,
    "SIMULATION SNS"
  );

  return {
    snapshot: {
      mode: "SIMULATION FALLBACK",
      region: aws.region,
      count: publicSimTrips.length,
      trips: publicSimTrips,
      alertLog: reconciledSimLog,
      scenarioAnchoredAt: memAnchorIso,
      lastPolledAt: nowIso,
      serviceHealth: {
        storage: false,
        evaluator: false,
        alerts: false,
        scheduler: false,
      },
    },
    polledCount: updatedTrips.length,
    suppressedCount,
    executionTrace: sanitizeTrace({
      eventId,
      operation: "EVENTBRIDGE_POLL",
      mode: "SIMULATION FALLBACK",
      region: aws.region,
      timestamp: nowIso,
      corridorLabel: `${updatedTrips.length} corridors scanned`,
      dynamoDb: {
        tableName: "FoglineTrips (in-memory)",
        status: "SIMULATED",
        timestamp: nowIso,
      },
      lambda: {
        functionName: "risk-evaluator (local)",
        invoked: false,
        durationMs: Math.max(1, Math.round(performance.now() - pollStart)),
      },
      sns: {
        topicArn: aws.topicArn,
        status:
          publishedCount > 0
            ? "SENT"
            : suppressedCount > 0
              ? "DEDUPLICATED"
              : "NOT_TRIGGERED",
        messageId: lastPollMessageId,
        deduplicationReason:
          publishedCount > 0
            ? `Published ${publishedCount} alert(s) on poll`
            : suppressedCount > 0
              ? `Suppressed ${suppressedCount} duplicate alert(s) — cooldown active`
              : "No new MISS_LIKELY transitions",
      },
    }),
  };
}

export interface WebhookIngestInput {
  trainNo: string;
  stationCode: string;
  delayMin: number;
  visibilityMeters?: number;
  source?: IngestionSource;
  webhookAuth?: string;
}

export async function ingestExternalWebhook(input: WebhookIngestInput): Promise<{
  trip: TripRecord;
  alertEntry: AlertDispatchRecord | null;
  mode: BackendMode;
  source: IngestionSource;
  executionTrace: ExecutionTrace;
  publishCapReached?: boolean;
  resetAt?: string;
  retryAfterSec?: number;
}> {
  const aws = resolveAwsConfig();
  const mem = getMemoryStore();
  const now = new Date();
  const nowIso = now.toISOString();
  const eventId = createCorrelationId("evt-wh");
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
    const cycleId = getJourneyCycleId(target.leg1.scheduledDep);
    const previousStatus = target.evaluation.status;
    const evaluation = evaluateTripRisk(target, nextDelayMin);
    const decision = evaluateAlertDeduplication({
      tripId: target.id,
      previousStatus,
      nextStatus: evaluation.status,
      currentDelayMin: nextDelayMin,
      lastAlertDelayMin: target.lastAlertDelayMin,
      lastAlertAt: target.lastAlertAt,
      lastAlertCycleId: target.lastAlertCycleId,
      leg1ScheduledDep: target.leg1.scheduledDep,
      cycleId,
      previousProjectedLeg1Arr: target.evaluation.projectedLeg1Arr,
      projectedLeg1Arr: evaluation.projectedLeg1Arr,
      nowIso,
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
      lastAlertCycleId: decision.shouldAlert ? cycleId : target.lastAlertCycleId,
      alertCount: decision.shouldAlert
        ? target.alertCount + 1
        : target.alertCount,
      evaluation,
      auditTrail: [...newEvents, ...target.auditTrail].slice(0, 12),
      lastEvaluatedAt: nowIso,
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
      const anchorIso = await loadOrInitScenarioAnchor({
        client,
        tableName: aws.tableName,
        fallbackNow: now,
      });
      const scan = await client.send(
        new ScanCommand({
          TableName: aws.tableName,
          FilterExpression: "attribute_not_exists(itemType)",
        })
      );
      const items = reanchorDemoTrips(
        filterTripRecords(
          (scan.Items ?? []) as Array<Record<string, unknown>>
        ),
        new Date(anchorIso)
      );
      const target = findMatch(items);
      if (!target) {
        throw new Error(
          `No monitored corridor matched train ${normalizedTrain} at ${normalizedStation}.`
        );
      }

      let lambdaInvoked = false;
      let lambdaStatusCode: number | undefined;
      const lambdaStart = performance.now();
      if (aws.lambdaName) {
        try {
          const lambda = new LambdaClient({ region: aws.region });
          const lambdaRes = await lambda.send(
            new InvokeCommand({
              FunctionName: aws.lambdaName,
              InvocationType: "RequestResponse",
              Payload: Buffer.from(
                JSON.stringify({
                  mode: "WEBHOOK",
                  source,
                  tripId: target.id,
                  delayMin: nextDelayMin,
                })
              ),
            })
          );
          lambdaInvoked = true;
          lambdaStatusCode = lambdaRes.StatusCode ?? 200;
        } catch (lambdaErr) {
          console.warn(
            "[fogline/store] Lambda webhook eval fallback:",
            lambdaErr instanceof Error ? lambdaErr.message : String(lambdaErr)
          );
        }
      }
      const lambdaDurationMs = Math.max(
        1,
        Math.round(performance.now() - lambdaStart)
      );

      const { updatedTrip, alertEntry, shouldPublishSns } = buildUpdatedTrip(
        target,
        "AWS SNS"
      );

      let snsMessageId: string | undefined;
      let dedupeLockStatus: string | undefined;
      let publishCapReached = false;
      let capResetAt: string | undefined;
      let capRetryAfterSec: number | undefined;

      if (shouldPublishSns && alertEntry) {
        const lockRes = await acquireDynamoDbDedupeLock({
          client,
          tableName: aws.tableName,
          tripId: updatedTrip.id,
          cycleId: getJourneyCycleId(updatedTrip.leg1.scheduledDep),
          currentDelayMin: updatedTrip.currentDelayMin,
          dedupeKey: alertEntry.deduplicationKey,
          nowIso,
        });
        dedupeLockStatus = lockRes.lockStatus;
        alertEntry.dedupeMethod = lockRes.lockStatus;

        if (lockRes.acquired && aws.topicArn) {
          const capRes = await acquireDynamoDbSnsPublishCap({
            client,
            tableName: aws.tableName,
            nowIso,
          });
          if (!capRes.allowed) {
            publishCapReached = true;
            capResetAt = capRes.resetAt;
            capRetryAfterSec = capRes.retryAfterSec;
            alertEntry.suppressed = true;
            alertEntry.reason = capRes.capStatus;
            alertEntry.dedupeMethod = capRes.capStatus;
            dedupeLockStatus = capRes.capStatus;
            updatedTrip.alertCount = target.alertCount;
            updatedTrip.lastAlertAt = target.lastAlertAt;
            updatedTrip.lastAlertDelayMin = target.lastAlertDelayMin;
            updatedTrip.lastAlertCycleId = target.lastAlertCycleId;
            updatedTrip.sentAlerts = target.sentAlerts;
            if (updatedTrip.auditTrail[0]?.source === "SNS") {
              updatedTrip.auditTrail[0] = {
                ...updatedTrip.auditTrail[0],
                action: "Alert Blocked by Hourly Cap",
                detail: capRes.capStatus,
                status: "SUPPRESSED",
              };
            }
          } else {
            const sns = new SNSClient({ region: aws.region });
            const snsRes = await sns.send(
              new PublishCommand({
                TopicArn: aws.topicArn,
                Subject: alertEntry.subject.slice(0, 100),
                Message: alertEntry.bodyPreview,
              })
            );
            snsMessageId = snsRes.MessageId;
            alertEntry.snsMessageId = snsRes.MessageId;
            if (snsRes.MessageId) {
              updatedTrip.lastSnsMessageId = snsRes.MessageId;
              updatedTrip.sentAlerts = [
                sanitizeAlertForPublic(alertEntry),
                ...(target.sentAlerts ?? []),
              ].slice(0, 50);
              if (updatedTrip.auditTrail[0]?.source === "SNS") {
                updatedTrip.auditTrail[0] = {
                  ...updatedTrip.auditTrail[0],
                  detail: `${updatedTrip.auditTrail[0].detail} | ${lockRes.lockStatus} | MessageId: ${snsRes.MessageId}`,
                };
              }
            }
          }
        } else if (!lockRes.acquired) {
          alertEntry.suppressed = true;
          alertEntry.reason =
            "DEDUPLICATED — ConditionalCheckFailedException (DynamoDB lock active)";
          updatedTrip.alertCount = target.alertCount;
          updatedTrip.lastAlertAt = target.lastAlertAt;
          updatedTrip.lastAlertDelayMin = target.lastAlertDelayMin;
          updatedTrip.lastAlertCycleId = target.lastAlertCycleId;
          if (updatedTrip.auditTrail[0]?.source === "SNS") {
            updatedTrip.auditTrail[0] = {
              ...updatedTrip.auditTrail[0],
              action: "Alert Deduplicated (DynamoDB Lock)",
              detail: alertEntry.reason,
              status: "SUPPRESSED",
            };
          }
        }
      } else if (alertEntry?.suppressed) {
        dedupeLockStatus = "DEDUPLICATED — cooldown active";
        alertEntry.dedupeMethod = dedupeLockStatus;
      }

      const ddbTimestamp = new Date().toISOString();
      await client.send(
        new PutCommand({
          TableName: aws.tableName,
          Item: stripTransientFields(updatedTrip),
        })
      );

      if (alertEntry && !alertEntry.suppressed) {
        mem.alertLog = [alertEntry, ...mem.alertLog].slice(0, 100);
      }
      mem.trips = items.map((t) => (t.id === updatedTrip.id ? updatedTrip : t));
      mem.lastPolledAt = nowIso;

      const executionTrace: ExecutionTrace = {
        eventId,
        operation: "WEBHOOK",
        mode: "AWS LIVE",
        region: aws.region,
        timestamp: ddbTimestamp,
        tripId: updatedTrip.id,
        corridorLabel: updatedTrip.corridorLabel,
        webhookAuth: input.webhookAuth,
        dynamoDb: {
          tableName: aws.tableName,
          status: "WRITTEN",
          timestamp: ddbTimestamp,
          dedupeLockStatus,
        },
        lambda: {
          functionName: aws.lambdaName ?? "risk-evaluator",
          invoked: lambdaInvoked,
          durationMs: lambdaDurationMs,
          statusCode: lambdaStatusCode,
        },
        sns: {
          topicArn: aws.topicArn,
          status: alertEntry
            ? alertEntry.suppressed
              ? "DEDUPLICATED"
              : "SENT"
            : "NOT_TRIGGERED",
          messageId: snsMessageId,
          deduplicationReason: alertEntry?.reason,
          dedupeMethod: alertEntry?.dedupeMethod ?? dedupeLockStatus,
        },
      };

      return {
        trip: sanitizeTripForPublic(updatedTrip),
        alertEntry: alertEntry ? sanitizeAlertForPublic(alertEntry) : null,
        mode: "AWS LIVE",
        source,
        executionTrace: sanitizeTrace(executionTrace),
        publishCapReached,
        resetAt: capResetAt,
        retryAfterSec: capRetryAfterSec,
      };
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

  const memAnchorIso = await loadOrInitScenarioAnchor({ fallbackNow: now });
  const target = findMatch(reanchorDemoTrips(mem.trips, new Date(memAnchorIso)));
  if (!target) {
    throw new Error(
      `No monitored corridor matched train ${normalizedTrain} at ${normalizedStation}.`
    );
  }

  const simStart = performance.now();
  const { updatedTrip, alertEntry } = buildUpdatedTrip(target, "SIMULATION SNS");
  let snsMessageId: string | undefined;
  let publishCapReached = false;
  let capResetAt: string | undefined;
  let capRetryAfterSec: number | undefined;
  if (alertEntry && !alertEntry.suppressed) {
    const capRes = await acquireDynamoDbSnsPublishCap({ nowIso });
    if (!capRes.allowed) {
      publishCapReached = true;
      capResetAt = capRes.resetAt;
      capRetryAfterSec = capRes.retryAfterSec;
      alertEntry.suppressed = true;
      alertEntry.reason = capRes.capStatus;
      alertEntry.dedupeMethod = capRes.capStatus;
      updatedTrip.alertCount = target.alertCount;
      updatedTrip.lastAlertAt = target.lastAlertAt;
      updatedTrip.lastAlertDelayMin = target.lastAlertDelayMin;
      updatedTrip.lastAlertCycleId = target.lastAlertCycleId;
      updatedTrip.sentAlerts = target.sentAlerts;
      if (updatedTrip.auditTrail[0]?.source === "SNS") {
        updatedTrip.auditTrail[0] = {
          ...updatedTrip.auditTrail[0],
          action: "Alert Blocked by Hourly Cap",
          detail: capRes.capStatus,
          status: "SUPPRESSED",
        };
      }
    } else {
      snsMessageId = `sim-msg-${Date.now().toString(36)}`;
      alertEntry.snsMessageId = snsMessageId;
      updatedTrip.lastSnsMessageId = snsMessageId;
      updatedTrip.sentAlerts = [
        sanitizeAlertForPublic(alertEntry),
        ...(target.sentAlerts ?? []),
      ].slice(0, 50);
    }
  }

  mem.trips = mem.trips.map((t) => (t.id === updatedTrip.id ? updatedTrip : t));
  if (alertEntry && !alertEntry.suppressed) {
    mem.alertLog = [alertEntry, ...mem.alertLog].slice(0, 100);
  }
  mem.lastPolledAt = nowIso;

  return {
    trip: sanitizeTripForPublic(updatedTrip),
    alertEntry: alertEntry ? sanitizeAlertForPublic(alertEntry) : null,
    mode: "SIMULATION FALLBACK",
    source,
    publishCapReached,
    resetAt: capResetAt,
    retryAfterSec: capRetryAfterSec,
    executionTrace: sanitizeTrace({
      eventId,
      operation: "WEBHOOK",
      mode: "SIMULATION FALLBACK",
      region: aws.region,
      timestamp: nowIso,
      tripId: updatedTrip.id,
      corridorLabel: updatedTrip.corridorLabel,
      webhookAuth: input.webhookAuth,
      dynamoDb: {
        tableName: "FoglineTrips (in-memory)",
        status: "SIMULATED",
        timestamp: nowIso,
      },
      lambda: {
        functionName: "risk-evaluator (local)",
        invoked: false,
        durationMs: Math.max(1, Math.round(performance.now() - simStart)),
      },
      sns: {
        topicArn: aws.topicArn,
        status: alertEntry
          ? alertEntry.suppressed
            ? "DEDUPLICATED"
            : "SENT"
          : "NOT_TRIGGERED",
        messageId: snsMessageId,
        deduplicationReason: alertEntry?.reason,
      },
    }),
  };
}

export async function reanchorScenarioClock(
  referenceNow: Date = new Date()
): Promise<{
  snapshot: StoreSnapshot;
  scenarioAnchoredAt: string;
}> {
  const aws = resolveAwsConfig();
  const mem = getMemoryStore();
  const anchorIso = referenceNow.toISOString();
  mem.scenarioAnchoredAt = anchorIso;
  mem.trips = reanchorDemoTrips(mem.trips, referenceNow);

  if (aws.tableName && hasUsableAwsCredentials()) {
    try {
      const client = createDocClient(aws.region);
      await client.send(
        new PutCommand({
          TableName: aws.tableName,
          Item: {
            id: SCENARIO_ANCHOR_ID,
            itemType: "SCENARIO_CONFIG",
            anchoredAt: anchorIso,
            updatedAt: anchorIso,
          },
        })
      );
      const scan = await client.send(
        new ScanCommand({
          TableName: aws.tableName,
          FilterExpression: "attribute_not_exists(itemType)",
        })
      );
      const existing = filterTripRecords(
        (scan.Items ?? []) as Array<Record<string, unknown>>
      );
      const anchored = reanchorDemoTrips(existing, referenceNow);
      for (const trip of anchored) {
        await client.send(
          new PutCommand({
            TableName: aws.tableName,
            Item: stripTransientFields(trip),
          })
        );
      }
    } catch (error) {
      console.warn(
        "[fogline/store] AWS reanchorScenarioClock fell back to memory:",
        error instanceof Error ? error.message : String(error)
      );
    }
  }

  const snapshot = await getStoreSnapshot();
  return {
    snapshot,
    scenarioAnchoredAt: anchorIso,
  };
}
