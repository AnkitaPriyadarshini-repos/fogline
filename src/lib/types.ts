export type RiskStatus = "SAFE" | "WATCH" | "MISS_LIKELY";

export type BackendMode = "AWS LIVE" | "SIMULATION FALLBACK";

export interface TrainLeg {
  trainNumber: string;
  trainName: string;
  fromCode: string;
  fromName: string;
  toCode: string;
  toName: string;
  scheduledDep: string; // ISO-8601 timestamp with +05:30
  scheduledArr: string; // ISO-8601 timestamp with +05:30
  platform: string;
}

export type TimetableSourceType = "VERIFIED_IRCTC" | "ILLUSTRATIVE";

export interface FallbackTrain {
  trainNumber: string;
  trainName: string;
  fromCode: string;
  toCode: string;
  scheduledDep: string;
  scheduledArr: string;
  platform: string;
  seatClassSummary: string;
  timetableType?: TimetableSourceType;
  timetableLabel?: string;
}

export interface SelectedFallback extends FallbackTrain {
  connectionMarginMin: number;
  arrivalAfterTransferMin: number;
}

export interface AlertDispatchRecord {
  id: string;
  tripId: string;
  cycleId?: string;
  corridorLabel: string;
  recipientEmail: string;
  deduplicationKey: string;
  dispatchedAt: string;
  delayMinAtAlert: number;
  previousStatus: RiskStatus;
  newStatus: RiskStatus;
  reason: string;
  subject: string;
  bodyPreview: string;
  transport: "AWS SNS" | "SIMULATION SNS" | "DEMO_SEED";
  isSeeded?: boolean;
  suppressed: boolean;
  snsMessageId?: string;
  dedupeMethod?: string;
}

export interface ExecutionTrace {
  eventId: string;
  operation:
    | "SIMULATE"
    | "RESET"
    | "EVENTBRIDGE_POLL"
    | "WEBHOOK"
    | "CREATE_TRIP";
  mode: BackendMode;
  region: string;
  timestamp: string;
  tripId?: string;
  corridorLabel?: string;
  webhookAuth?: string;
  dynamoDb: {
    tableName: string;
    status: "WRITTEN" | "SIMULATED";
    timestamp: string;
    dedupeLockStatus?: string;
  };
  lambda: {
    functionName: string;
    invoked: boolean;
    durationMs: number;
    statusCode?: number;
  };
  sns: {
    topicArn: string | null;
    status: "SENT" | "DEDUPLICATED" | "NOT_TRIGGERED";
    messageId?: string;
    deduplicationReason?: string;
    dedupeMethod?: string;
  };
}

export type IngestionSource = "NTES" | "RailYatri" | "IMD_WEBHOOK";

export interface AuditEvent {
  id: string;
  timestamp: string;
  source:
    | "EventBridge"
    | "Lambda"
    | "DynamoDB"
    | "SNS"
    | "Simulator"
    | IngestionSource;
  action: string;
  detail: string;
  status: "OK" | "ALERT" | "SUPPRESSED";
}

export interface RiskEvaluation {
  scheduledGapMin: number;
  currentDelayMin: number;
  projectedLeg1Arr: string;
  effectiveBufferMin: number;
  personalBufferMin: number;
  netMarginMin: number;
  fogSeverityMultiplier: number;
  baseSigmoidScore: number;
  riskScore: number;
  status: RiskStatus;
  selectedFallback: SelectedFallback | null;
}

export interface JunctionWeatherSummary {
  stationCode: string;
  stationName: string;
  source: "OPEN_METEO" | "SIMULATED_FALLBACK";
  visibilityMeters: number;
  relativeHumidityPct: number;
  weatherCode: number;
  weatherSummary: string;
  observedAt: string;
}

export interface TripRecord {
  id: string;
  corridorLabel: string;
  corridorTag: string;
  timetableType?: TimetableSourceType;
  timetableLabel?: string;
  timetableBasis?: string;
  fogCorridorLevel: "LOW" | "MODERATE" | "SEVERE";
  fogSeverityMultiplier: number;
  leg1: TrainLeg;
  leg2: TrainLeg;
  stationTransferMin: number;
  personalBufferMin: number;
  baselineDelayMin: number;
  currentDelayMin: number;
  visibilityMeters?: number;
  liveWeather?: JunctionWeatherSummary;
  alertEmail: string;
  lastAlertAt: string | null;
  lastAlertDelayMin: number | null;
  lastAlertCycleId?: string | null;
  lastSnsMessageId?: string;
  sentAlerts?: AlertDispatchRecord[];
  alertCount: number;
  candidateFallbacks: FallbackTrain[];
  evaluation: RiskEvaluation;
  auditTrail: AuditEvent[];
  lastEvaluatedAt?: string;
  updatedAt: string;
}

export interface CreateTripInput {
  leg1TrainNumber: string;
  leg1TrainName: string;
  fromCode: string;
  fromName: string;
  transferCode: string;
  transferName: string;
  leg1ScheduledDep: string;
  leg1ScheduledArr: string;
  leg1Platform?: string;
  leg2TrainNumber: string;
  leg2TrainName: string;
  toCode: string;
  toName: string;
  leg2ScheduledDep: string;
  leg2ScheduledArr: string;
  leg2Platform?: string;
  stationTransferMin: number;
  personalBufferMin: number;
  initialDelayMin?: number;
  fogCorridorLevel?: "LOW" | "MODERATE" | "SEVERE";
  alertEmail: string;
}

export interface ServiceHealthFlags {
  storage: boolean;
  evaluator: boolean;
  alerts: boolean;
  scheduler: boolean;
}

export interface StoreSnapshot {
  mode: BackendMode;
  region: string;
  count?: number;
  trips: TripRecord[];
  alertLog: AlertDispatchRecord[];
  scenarioAnchoredAt: string;
  lastPolledAt: string;
  serviceHealth?: ServiceHealthFlags;
}
