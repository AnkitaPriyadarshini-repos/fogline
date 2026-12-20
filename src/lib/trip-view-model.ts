import {
  formatIstTime,
  formatLiveVisibilityCondition,
} from "./format";
import type { TripRecord } from "./types";

export interface TripCardViewModel {
  liveNowLabel: string;
  scenarioTimeLabel: string;
  timetableBasisLabel: string;
  legPhaseLabel: string | null;
  isLeg1Arrived: boolean;
}

export function buildTripCardViewModel(
  trip: TripRecord,
  nowMs: number = Date.now()
): TripCardViewModel {
  const isLiveOpenMeteo = trip.liveWeather?.source === "OPEN_METEO";
  const liveVisText =
    isLiveOpenMeteo && trip.liveWeather
      ? formatLiveVisibilityCondition(trip.liveWeather.visibilityMeters)
      : null;

  const liveNowLabel =
    isLiveOpenMeteo && liveVisText
      ? `Live now · Open-Meteo (${liveVisText})`
      : "Live weather unavailable";

  const arrIst = formatIstTime(trip.leg1.scheduledArr);
  const scenarioTimeLabel = `Scenario fog event at ${arrIst} IST at ${trip.leg1.toCode} (+${trip.currentDelayMin}m, not now)`;

  const timetableBasisLabel = `Timetable: ${trip.timetableBasis ?? "approximate"}`;

  const dep1Ms = Date.parse(trip.leg1.scheduledDep);
  const arr1Ms = Date.parse(trip.leg1.scheduledArr);
  const projectedArr1Ms = Number.isNaN(arr1Ms)
    ? NaN
    : arr1Ms + trip.currentDelayMin * 60_000;

  let legPhaseLabel: string | null = null;
  let isLeg1Arrived = false;
  if (!Number.isNaN(projectedArr1Ms) && nowMs >= projectedArr1Ms) {
    legPhaseLabel = "Leg 1 arrived; connection window closed";
    isLeg1Arrived = true;
  } else if (!Number.isNaN(dep1Ms) && nowMs >= dep1Ms) {
    legPhaseLabel = "Leg 1 en route";
  }

  return {
    liveNowLabel,
    scenarioTimeLabel,
    timetableBasisLabel,
    legPhaseLabel,
    isLeg1Arrived,
  };
}
