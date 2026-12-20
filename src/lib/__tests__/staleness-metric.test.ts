import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildMaxTripStalenessEmfLog,
  computeMaxTripStalenessSeconds,
  STALENESS_METRIC_DIMENSION_NAME,
  STALENESS_METRIC_DIMENSION_VALUE,
  STALENESS_METRIC_DIMENSIONS_MAP,
  STALENESS_METRIC_NAME,
  STALENESS_METRIC_NAMESPACE,
} from "../staleness-metric";

describe("staleness-metric: MaxTripStalenessSeconds & CloudWatch EMF", () => {
  it("computes max(now - updatedAt) in seconds across monitored trips", () => {
    const nowMs = Date.parse("2026-12-19T18:00:00.000Z");
    const trips = [
      { updatedAt: "2026-12-19T17:58:00.000Z" }, // 120s
      { updatedAt: "2026-12-19T17:48:00.000Z" }, // 720s (> 600s alarm threshold)
      { updatedAt: "2026-12-19T17:55:00.000Z" }, // 300s
    ];
    expect(computeMaxTripStalenessSeconds(trips, nowMs)).toBe(720);
    expect(computeMaxTripStalenessSeconds([], nowMs)).toBe(0);
  });

  it("builds EMF payload matching exported single-source-of-truth constants used by amplify/backend.ts", () => {
    const nowMs = 1_797_703_200_000;
    const emf = buildMaxTripStalenessEmfLog(720, nowMs) as {
      _aws: {
        Timestamp: number;
        CloudWatchMetrics: Array<{
          Namespace: string;
          Dimensions: string[][];
          Metrics: Array<{ Name: string; Unit: string }>;
        }>;
      };
      Service: string;
      MaxTripStalenessSeconds: number;
      [key: string]: unknown;
    };

    expect(emf._aws.Timestamp).toBe(nowMs);
    expect(emf._aws.CloudWatchMetrics[0].Namespace).toBe(
      STALENESS_METRIC_NAMESPACE
    );
    expect(emf._aws.CloudWatchMetrics[0].Dimensions).toEqual([
      [STALENESS_METRIC_DIMENSION_NAME],
    ]);
    expect(emf._aws.CloudWatchMetrics[0].Metrics[0]).toEqual({
      Name: STALENESS_METRIC_NAME,
      Unit: "Seconds",
    });
    expect(emf[STALENESS_METRIC_DIMENSION_NAME]).toBe(
      STALENESS_METRIC_DIMENSION_VALUE
    );
    expect(STALENESS_METRIC_DIMENSIONS_MAP).toEqual({
      [STALENESS_METRIC_DIMENSION_NAME]: STALENESS_METRIC_DIMENSION_VALUE,
    });
    expect(emf[STALENESS_METRIC_NAME]).toBe(720);

    // Single-source-of-truth check: amplify/backend.ts reads the shared JSON constants and wires them into CloudWatch
    const backendSource = fs.readFileSync(
      path.resolve(process.cwd(), "amplify/backend.ts"),
      "utf8"
    );
    expect(backendSource).toContain("staleness-metric-constants.json");
    expect(backendSource).toContain("STALENESS_METRIC_NAMESPACE");
    expect(backendSource).toContain("STALENESS_METRIC_NAME");
    expect(backendSource).toContain("STALENESS_METRIC_DIMENSIONS_MAP");
  });
});
