import {
  formatIstTime,
  formatLiveVisibilityCondition,
} from "./format";
import {
  evaluateAlertDeduplication,
  evaluateTripRisk,
  getJourneyCycleId,
  type AlertDecisionResult,
} from "./risk-engine";
import type {
  AlertDispatchRecord,
  RiskEvaluation,
  StoreSnapshot,
  TripRecord,
} from "./types";

export const JUDGE_REPLAY_TRIP_ID = "trip-bbs-hwh-ndls";

export interface JudgeReplayEvaluation {
  evaluation: RiskEvaluation;
  cycleId: string;
  liveWeatherAvailable: boolean;
  liveWeatherLabel: string;
  scenarioContextLabel: string;
  projectedArrivalIst: string;
  dedupeDecision: AlertDecisionResult;
}

export function pickJudgeReplayTrip(snapshot: StoreSnapshot): TripRecord {
  const match = snapshot.trips.find((t) => t.id === JUDGE_REPLAY_TRIP_ID);
  if (match) return match;
  if (snapshot.trips.length > 0) return snapshot.trips[0];
  throw new Error("No trips available for judge replay.");
}

export function computeJudgeReplayEvaluation(
  trip: TripRecord,
  replayDelayMin: number
): JudgeReplayEvaluation {
  const clampedDelay = Math.max(0, Math.round(replayDelayMin));
  const evaluation = evaluateTripRisk(trip, clampedDelay);
  const cycleId = getJourneyCycleId(trip.leg1.scheduledDep);

  const liveWeatherAvailable = trip.liveWeather?.source === "OPEN_METEO";
  const liveWeatherLabel =
    liveWeatherAvailable && trip.liveWeather
      ? `${trip.liveWeather.stationCode} · ${formatLiveVisibilityCondition(
          trip.liveWeather.visibilityMeters
        )} · ${trip.liveWeather.relativeHumidityPct}% RH`
      : "Live weather unavailable";

  const scenarioArrIst = formatIstTime(trip.leg1.scheduledArr);
  const scenarioContextLabel = `Scenario fog event placed on the timetable at ${scenarioArrIst} IST at ${trip.leg1.toCode} (+${clampedDelay}m delay, not now)`;

  const dedupeDecision = evaluateAlertDeduplication({
    tripId: trip.id,
    previousStatus: trip.evaluation.status,
    nextStatus: evaluation.status,
    currentDelayMin: clampedDelay,
    lastAlertDelayMin: trip.lastAlertDelayMin,
    lastAlertAt: trip.lastAlertAt,
    lastAlertCycleId: trip.lastAlertCycleId,
    leg1ScheduledDep: trip.leg1.scheduledDep,
    cycleId,
    previousProjectedLeg1Arr: trip.evaluation.projectedLeg1Arr,
    projectedLeg1Arr: evaluation.projectedLeg1Arr,
  });

  return {
    evaluation,
    cycleId,
    liveWeatherAvailable,
    liveWeatherLabel,
    scenarioContextLabel,
    projectedArrivalIst: formatIstTime(evaluation.projectedLeg1Arr),
    dedupeDecision,
  };
}

export function pickLatestRealAlert(
  alertLog: AlertDispatchRecord[],
  preferredTripId: string = JUDGE_REPLAY_TRIP_ID
): AlertDispatchRecord | null {
  const realAlerts = alertLog.filter(
    (entry) =>
      !entry.isSeeded &&
      entry.transport !== "DEMO_SEED" &&
      !entry.suppressed &&
      Boolean(entry.snsMessageId)
  );
  if (realAlerts.length === 0) return null;

  const preferred = realAlerts.find((entry) => entry.tripId === preferredTripId);
  return preferred ?? realAlerts[0];
}
