import type { TripRecord } from "./types";

export const STALENESS_METRIC_NAMESPACE = "Fogline/Evaluator";
export const STALENESS_METRIC_NAME = "MaxTripStalenessSeconds";

/**
 * Computes max staleness in seconds (now - updatedAt) across all trips.
 */
export function computeMaxTripStalenessSeconds(
  trips: Array<Pick<TripRecord, "updatedAt">>,
  nowMs: number = Date.now()
): number {
  let maxSec = 0;
  for (const trip of trips) {
    const updatedMs = Date.parse(trip.updatedAt);
    if (Number.isNaN(updatedMs)) continue;
    const ageSec = Math.max(0, Math.round((nowMs - updatedMs) / 1000));
    if (ageSec > maxSec) {
      maxSec = ageSec;
    }
  }
  return maxSec;
}

/**
 * Builds an AWS CloudWatch Embedded Metric Format (EMF) JSON log payload
 * for the Fogline/Evaluator MaxTripStalenessSeconds custom metric.
 */
export function buildMaxTripStalenessEmfLog(
  maxTripStalenessSeconds: number,
  nowMs: number = Date.now(),
  serviceName = "risk-evaluator"
): Record<string, unknown> {
  return {
    _aws: {
      Timestamp: nowMs,
      CloudWatchMetrics: [
        {
          Namespace: STALENESS_METRIC_NAMESPACE,
          Dimensions: [["Service"]],
          Metrics: [
            {
              Name: STALENESS_METRIC_NAME,
              Unit: "Seconds",
            },
          ],
        },
      ],
    },
    Service: serviceName,
    [STALENESS_METRIC_NAME]: maxTripStalenessSeconds,
  };
}
