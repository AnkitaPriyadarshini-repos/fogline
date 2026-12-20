import { DEFAULT_SNS_HOURLY_CAP } from "./dedupe-lock";
import {
  STALENESS_METRIC_DIMENSION_NAME,
  STALENESS_METRIC_DIMENSION_VALUE,
  STALENESS_METRIC_NAME,
  STALENESS_METRIC_NAMESPACE,
} from "./staleness-metric";

export interface WellArchitectedRow {
  pillar: string;
  implementedControl: string;
  repoArtifact: string;
}

export interface CloudWatchAlarmSpec {
  alarmName: string;
  metric: string;
  threshold: string;
  evaluationPeriods: number;
  treatMissingData: string;
  targetTopic: string;
}

export const EXPECTED_EVIDENCE_SCREENSHOTS = [
  {
    filename: "alert-email-and-dashboard.png",
    title: "Same-Session Alert Email & Dashboard Execution Trace",
    caption:
      "Demonstrates matching subject line, projected IST arrival/fallback times, and live snsMessageId.",
  },
  {
    filename: "alarm-dlq-firing.png",
    title: "DLQ Depth Alarm Firing (fogline-evaluator-dlq-depth)",
    caption:
      "Async failure routed via SQS DLQ firing into isolated fogline-ops-alerts SNS topic.",
  },
  {
    filename: "alarm-stale-firing.png",
    title: "Stale Evaluation Alarm Firing (fogline-stale-evaluations)",
    caption:
      "BREACHING trigger when MaxTripStalenessSeconds exceeds 600s or 5-minute datapoints stop.",
  },
  {
    filename: "verify-live-pass.png",
    title: "Live Audit Script PASS Output (scripts/verify-live.sh)",
    caption:
      "Read-only check confirming 401 fail-closed mutations, alertCount parity, freshness, and zero leaked secrets.",
  },
] as const;

export const WELL_ARCHITECTED_ROWS: WellArchitectedRow[] = [
  {
    pillar: "Security",
    implementedControl:
      "Fail-closed HMAC-SHA256 webhook verification (crypto.timingSafeEqual), least-privilege FoglineAmplifyComputeRole IAM policy, sanitized public API stripping ARNs/account IDs/emails, and rotating UI tokens documented as abuse friction (not auth).",
    repoArtifact: "src/lib/webhook-auth.ts · src/app/api/trips/route.ts",
  },
  {
    pillar: "Reliability",
    implementedControl: `EventBridge 5m cron retries (retryAttempts: 2), async Lambda onFailure -> SQS DLQ (fogline-evaluator-dlq), atomic DynamoDB conditional dedupe locks per IST journey cycle, durable sentAlerts receipts, and a global ${DEFAULT_SNS_HOURLY_CAP}/hr SNS publish cap.`,
    repoArtifact: "amplify/backend.ts · src/lib/dedupe-lock.ts · src/lib/store.ts",
  },
  {
    pillar: "Operational Excellence",
    implementedControl: `Dedicated ops SNS topic (fogline-ops-alerts) isolated from passengers, CloudWatch EMF ${STALENESS_METRIC_NAMESPACE} ${STALENESS_METRIC_NAME} emitted on every evaluator run, and read-only scripts/verify-live.sh audit.`,
    repoArtifact:
      "amplify/functions/risk-evaluator/handler.ts · scripts/verify-live.sh",
  },
  {
    pillar: "Performance Efficiency",
    implementedControl:
      "Pure deterministic TypeScript risk math (O(n) candidate filter), 5-minute in-memory caching for Open-Meteo junction visibility with 3s abort timeouts, and fast SSR snapshot hydration.",
    repoArtifact: "src/lib/risk-engine.ts · src/lib/fog-weather.ts",
  },
  {
    pillar: "Cost Optimization",
    implementedControl: `On-demand DynamoDB PAY_PER_REQUEST billing, single-table design, global ${DEFAULT_SNS_HOURLY_CAP}/hr SNS cap and 8/min UI rate limits preventing runaway fan-out, and keyless Open-Meteo CC BY 4.0 readings.`,
    repoArtifact: "amplify/backend.ts · src/lib/rate-limit.ts · docs/ARCHITECTURE-AND-COSTS.md",
  },
  {
    pillar: "Sustainability",
    implementedControl:
      "Serverless event-driven compute (5-minute cron Lambda + scale-to-zero SSR) avoiding idle 24/7 polling fleets, paired with lightweight deterministic heuristics instead of GPU ML inference.",
    repoArtifact: "amplify/backend.ts · src/lib/fog-forecast.ts",
  },
];

export const CLOUDWATCH_ALARM_SPECS: CloudWatchAlarmSpec[] = [
  {
    alarmName: "fogline-stale-evaluations",
    metric: `${STALENESS_METRIC_NAMESPACE} / ${STALENESS_METRIC_NAME} (${STALENESS_METRIC_DIMENSION_NAME}=${STALENESS_METRIC_DIMENSION_VALUE})`,
    threshold: "> 600 seconds",
    evaluationPeriods: 2,
    treatMissingData: "BREACHING",
    targetTopic: "fogline-ops-alerts",
  },
  {
    alarmName: "fogline-evaluator-errors",
    metric: "AWS/Lambda Errors (5m Sum)",
    threshold: ">= 1",
    evaluationPeriods: 1,
    treatMissingData: "NOT_BREACHING",
    targetTopic: "fogline-ops-alerts",
  },
  {
    alarmName: "fogline-evaluator-dlq-depth",
    metric: "AWS/SQS ApproximateNumberOfMessagesVisible (fogline-evaluator-dlq)",
    threshold: ">= 1",
    evaluationPeriods: 1,
    treatMissingData: "NOT_BREACHING",
    targetTopic: "fogline-ops-alerts",
  },
];
