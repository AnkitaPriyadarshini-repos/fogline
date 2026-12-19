import type {
  AlertDispatchRecord,
  FallbackTrain,
  RiskEvaluation,
  RiskStatus,
  SelectedFallback,
  TripRecord,
} from "./types";

const MS_PER_MIN = 60_000;

export const FOG_MULTIPLIER_BY_LEVEL: Record<
  "LOW" | "MODERATE" | "SEVERE",
  number
> = {
  LOW: 1.0,
  MODERATE: 1.12,
  SEVERE: 1.25,
};

export interface NumericRiskInput {
  scheduledGapMin: number;
  currentDelayMin: number;
  stationTransferMin: number;
  personalBufferMin: number;
  fogSeverityMultiplier?: number;
}

export interface NumericRiskOutput {
  effectiveBufferMin: number;
  netMarginMin: number;
  baseSigmoidScore: number;
  riskScore: number;
  status: RiskStatus;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Deterministic status classification based on personal risk margin:
 * - SAFE: netMarginMin >= 20
 * - WATCH: 0 <= netMarginMin < 20
 * - MISS_LIKELY: netMarginMin < 0
 */
export function classifyRiskStatus(netMarginMin: number): RiskStatus {
  if (netMarginMin >= 20) return "SAFE";
  if (netMarginMin >= 0) return "WATCH";
  return "MISS_LIKELY";
}

/**
 * Pure numeric risk calculation matching the core Fogline formula:
 *   effectiveBufferMin = (leg2ScheduledDep - (leg1ScheduledArr + currentDelayMin)) - stationTransferMin
 *   netMarginMin = effectiveBufferMin - personalBufferMin
 */
export function computeRiskFromMinutes(
  input: NumericRiskInput
): NumericRiskOutput {
  const {
    scheduledGapMin,
    currentDelayMin,
    stationTransferMin,
    personalBufferMin,
    fogSeverityMultiplier = 1.0,
  } = input;

  const effectiveBufferMin = Math.round(
    scheduledGapMin - currentDelayMin - stationTransferMin
  );
  const netMarginMin = Math.round(effectiveBufferMin - personalBufferMin);
  const status = classifyRiskStatus(netMarginMin);

  // Smooth sigmoid curve centered slightly above zero margin (6m) with scale 11m.
  // Lower netMarginMin produces a higher risk score; fogSeverityMultiplier amplifies
  // volatility on North India winter fog corridors.
  const baseSigmoidScore = round2(1 / (1 + Math.exp((netMarginMin - 6) / 11)));
  const riskScore = round2(
    clamp(baseSigmoidScore * fogSeverityMultiplier, 0.0, 1.0)
  );

  return {
    effectiveBufferMin,
    netMarginMin,
    baseSigmoidScore,
    riskScore,
    status,
  };
}

/**
 * Selects the earliest viable fallback train for Leg 2 whose departure
 * gives >= (stationTransferMin + 15) minutes after the delayed Leg 1 arrival.
 */
export function selectEarliestFallbackTrain(
  candidates: FallbackTrain[],
  projectedLeg1ArrIso: string,
  stationTransferMin: number,
  personalBufferMin = 15
): SelectedFallback | null {
  const projectedArrMs = Date.parse(projectedLeg1ArrIso);
  if (Number.isNaN(projectedArrMs) || candidates.length === 0) {
    return null;
  }

  const requiredPostArrivalMin = stationTransferMin + 15;
  const sorted = [...candidates].sort(
    (a, b) => Date.parse(a.scheduledDep) - Date.parse(b.scheduledDep)
  );

  for (const train of sorted) {
    const depMs = Date.parse(train.scheduledDep);
    if (Number.isNaN(depMs)) continue;

    const arrivalAfterTransferMin = Math.round(
      (depMs - projectedArrMs) / MS_PER_MIN
    );
    if (arrivalAfterTransferMin >= requiredPostArrivalMin) {
      return {
        ...train,
        arrivalAfterTransferMin,
        connectionMarginMin:
          arrivalAfterTransferMin - stationTransferMin - personalBufferMin,
      };
    }
  }

  return null;
}

/**
 * Evaluates a full two-leg trip record for a given Leg 1 delay in minutes.
 */
export function evaluateTripRisk(
  trip: Pick<
    TripRecord,
    | "leg1"
    | "leg2"
    | "stationTransferMin"
    | "personalBufferMin"
    | "fogSeverityMultiplier"
    | "candidateFallbacks"
  >,
  currentDelayMin: number
): RiskEvaluation {
  const leg1ArrMs = Date.parse(trip.leg1.scheduledArr);
  const leg2DepMs = Date.parse(trip.leg2.scheduledDep);
  const scheduledGapMin = Math.round((leg2DepMs - leg1ArrMs) / MS_PER_MIN);
  const projectedLeg1Arr = new Date(
    leg1ArrMs + currentDelayMin * MS_PER_MIN
  ).toISOString();

  const numeric = computeRiskFromMinutes({
    scheduledGapMin,
    currentDelayMin,
    stationTransferMin: trip.stationTransferMin,
    personalBufferMin: trip.personalBufferMin,
    fogSeverityMultiplier: trip.fogSeverityMultiplier,
  });

  const selectedFallback =
    numeric.status === "MISS_LIKELY"
      ? selectEarliestFallbackTrain(
          trip.candidateFallbacks,
          projectedLeg1Arr,
          trip.stationTransferMin,
          trip.personalBufferMin
        )
      : null;

  return {
    scheduledGapMin,
    currentDelayMin,
    projectedLeg1Arr,
    effectiveBufferMin: numeric.effectiveBufferMin,
    personalBufferMin: trip.personalBufferMin,
    netMarginMin: numeric.netMarginMin,
    fogSeverityMultiplier: trip.fogSeverityMultiplier,
    baseSigmoidScore: numeric.baseSigmoidScore,
    riskScore: numeric.riskScore,
    status: numeric.status,
    selectedFallback,
  };
}

export interface AlertDecisionInput {
  tripId: string;
  previousStatus: RiskStatus;
  nextStatus: RiskStatus;
  currentDelayMin: number;
  lastAlertDelayMin: number | null;
  lastAlertAt: string | null;
  lastAlertCycleId?: string | null;
  cycleId?: string;
  leg1ScheduledDep?: string;
  previousProjectedLeg1Arr?: string;
  projectedLeg1Arr?: string;
  nowIso?: string;
}

export interface AlertDecisionResult {
  shouldAlert: boolean;
  deduplicationKey: string;
  reason: string;
}

/**
 * Derive the journey cycle identifier as the IST calendar date (YYYY-MM-DD)
 * of Leg 1's scheduled departure.
 */
export function getJourneyCycleId(leg1ScheduledDep: string): string {
  const ms = Date.parse(leg1ScheduledDep);
  if (Number.isNaN(ms)) {
    const match = /^(\d{4}-\d{2}-\d{2})/.exec(leg1ScheduledDep);
    return match ? match[1] : "unknown-cycle";
  }
  const shifted = new Date(ms + 330 * 60_000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${shifted.getUTCFullYear()}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())}`;
}

/**
 * Fail-Safe Alert Deduplication:
 * Only fire an SNS alert when:
 *   1. Leg 1 has NOT already arrived (connection window still open), AND
 *   2. Transitioning INTO `MISS_LIKELY`, entering a fresh daily journey cycle,
 *      OR delay worsens by >= 30 min after the previous alert in the SAME cycle.
 * Never spam duplicate alerts on repeated EventBridge polls.
 */
export function evaluateAlertDeduplication(
  input: AlertDecisionInput
): AlertDecisionResult {
  const {
    tripId,
    previousStatus,
    nextStatus,
    currentDelayMin,
    lastAlertDelayMin,
    lastAlertAt,
    lastAlertCycleId,
    cycleId,
    leg1ScheduledDep,
    previousProjectedLeg1Arr,
    projectedLeg1Arr,
    nowIso,
  } = input;

  const resolvedCycleId =
    cycleId ?? (leg1ScheduledDep ? getJourneyCycleId(leg1ScheduledDep) : undefined);
  const cycleChanged = Boolean(
    resolvedCycleId && lastAlertCycleId && resolvedCycleId !== lastAlertCycleId
  );
  const effectiveLastAlertAt = cycleChanged ? null : lastAlertAt;
  const effectiveLastAlertDelayMin = cycleChanged ? null : lastAlertDelayMin;

  const keyPrefix = resolvedCycleId ? `${tripId}:${resolvedCycleId}` : tripId;
  const bucket = Math.floor(currentDelayMin / 30) * 30;
  const deduplicationKey = `${keyPrefix}:${nextStatus}:d${bucket}`;

  if (nowIso) {
    const nowMs = Date.parse(nowIso);
    const prevArrMs = previousProjectedLeg1Arr
      ? Date.parse(previousProjectedLeg1Arr)
      : NaN;
    const projMs = projectedLeg1Arr ? Date.parse(projectedLeg1Arr) : NaN;
    if (
      !Number.isNaN(nowMs) &&
      ((!Number.isNaN(prevArrMs) && nowMs >= prevArrMs) ||
        (!Number.isNaN(projMs) && nowMs >= projMs))
    ) {
      return {
        shouldAlert: false,
        deduplicationKey: `${keyPrefix}:LEG1_ARRIVED:d${bucket}`,
        reason: "Leg 1 arrived; connection window closed — alert suppressed.",
      };
    }
  }

  if (nextStatus !== "MISS_LIKELY") {
    return {
      shouldAlert: false,
      deduplicationKey,
      reason: `Status ${nextStatus} — SNS alert threshold is MISS_LIKELY (netMarginMin < 0).`,
    };
  }

  if (previousStatus !== "MISS_LIKELY") {
    return {
      shouldAlert: true,
      deduplicationKey: `${keyPrefix}:TRANSITION_MISS_LIKELY:d${currentDelayMin}`,
      reason: `Transitioned ${previousStatus} -> MISS_LIKELY at +${currentDelayMin}m fog delay.`,
    };
  }

  if (effectiveLastAlertAt === null || effectiveLastAlertDelayMin === null) {
    return {
      shouldAlert: true,
      deduplicationKey: `${keyPrefix}:INITIAL_MISS_LIKELY:d${currentDelayMin}`,
      reason: cycleChanged
        ? `Fresh journey cycle (${resolvedCycleId}) MISS_LIKELY alert at +${currentDelayMin}m fog delay.`
        : `First MISS_LIKELY alert recorded at +${currentDelayMin}m fog delay.`,
    };
  }

  const worseningMin = currentDelayMin - effectiveLastAlertDelayMin;
  if (worseningMin >= 30) {
    return {
      shouldAlert: true,
      deduplicationKey: `${keyPrefix}:ESCALATION_30M:d${currentDelayMin}`,
      reason: `Delay worsened by +${worseningMin}m (>= 30m threshold since last alert at +${effectiveLastAlertDelayMin}m).`,
    };
  }

  return {
    shouldAlert: false,
    deduplicationKey,
    reason: `Deduplicated: prior SNS alert sent at +${effectiveLastAlertDelayMin}m (+${worseningMin}m delta < 30m threshold).`,
  };
}

export function buildSnsAlertPayload(params: {
  trip: TripRecord;
  evaluation: RiskEvaluation;
  decision: AlertDecisionResult;
  previousStatus: RiskStatus;
  transport: AlertDispatchRecord["transport"];
  nowIso: string;
}): AlertDispatchRecord {
  const { trip, evaluation, decision, previousStatus, transport, nowIso } =
    params;
  const timetableNote =
    trip.timetableType === "ILLUSTRATIVE" ||
    evaluation.selectedFallback?.timetableType === "ILLUSTRATIVE"
      ? "Timetable Note: illustrative timetable"
      : trip.timetableLabel
        ? `Timetable Note: ${trip.timetableLabel}`
        : null;

  const fallbackLine = evaluation.selectedFallback
    ? `Recommended Fallback: ${evaluation.selectedFallback.trainNumber} ${evaluation.selectedFallback.trainName} (Dep ${formatIstShort(evaluation.selectedFallback.scheduledDep)}, +${evaluation.selectedFallback.connectionMarginMin}m net transfer margin${
        evaluation.selectedFallback.timetableType === "ILLUSTRATIVE"
          ? ", illustrative timetable"
          : ""
      })`
    : "No same-day fallback meets >= transfer + 15m constraint; manual rebooking advised.";

  const subject = `[FOGLINE ALERT] ${trip.corridorLabel} — MISS_LIKELY (Separate Ticket Risk ${evaluation.riskScore.toFixed(2)}, +${evaluation.currentDelayMin}m delay)`;
  const bodyPreview = [
    `Corridor: ${trip.corridorLabel} (${trip.leg1.trainNumber} -> ${trip.leg2.trainNumber}) · Journey type: separate tickets (broken journey)`,
    `Leg 1 Projected Arr (${trip.leg1.toCode}): ${formatIstShort(evaluation.projectedLeg1Arr)} (+${evaluation.currentDelayMin}m delay)`,
    `Effective Buffer: ${evaluation.effectiveBufferMin}m | Net Margin: ${evaluation.netMarginMin}m | Risk Score: ${evaluation.riskScore.toFixed(2)}`,
    `Notice: Because Leg 2 (${trip.leg2.trainNumber}) is a separate booking ending/starting at ${trip.leg1.toCode}, your second ticket may need rebooking or cancellation (check IRCTC rules).`,
    fallbackLine,
    `Times are approximate; confirm on NTES or the IRCTC app.${timetableNote ? ` (${timetableNote})` : ""}`,
    `Dedup Key: ${decision.deduplicationKey}`,
  ].join("\n");

  const cycleId = getJourneyCycleId(trip.leg1.scheduledDep);

  return {
    id: `sns-${trip.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    tripId: trip.id,
    cycleId,
    corridorLabel: trip.corridorLabel,
    recipientEmail: trip.alertEmail,
    deduplicationKey: decision.deduplicationKey,
    dispatchedAt: nowIso,
    delayMinAtAlert: evaluation.currentDelayMin,
    previousStatus,
    newStatus: evaluation.status,
    reason: decision.reason,
    subject,
    bodyPreview,
    transport,
    suppressed: !decision.shouldAlert,
  };
}

export function formatIstShort(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}
