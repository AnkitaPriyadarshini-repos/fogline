import { describe, expect, it } from "vitest";
import {
  classifyRiskStatus,
  computeRiskFromMinutes,
  evaluateAlertDeduplication,
  evaluateTripRisk,
  selectEarliestFallbackTrain,
} from "../risk-engine";
import { createSeedState } from "../sample-routes";
import type { FallbackTrain } from "../types";

describe("risk-engine: boundary conditions", () => {
  it("classifies SAFE, WATCH, and MISS_LIKELY across exact boundaries", () => {
    expect(classifyRiskStatus(25)).toBe("SAFE");
    expect(classifyRiskStatus(20)).toBe("SAFE");
    expect(classifyRiskStatus(19)).toBe("WATCH");
    expect(classifyRiskStatus(0)).toBe("WATCH");
    expect(classifyRiskStatus(-1)).toBe("MISS_LIKELY");
    expect(classifyRiskStatus(-30)).toBe("MISS_LIKELY");
  });

  it("computes effectiveBufferMin and netMarginMin accurately from formula", () => {
    // scheduledGap = 75m, delay = 10m, transfer = 25m -> effectiveBuffer = 40m
    // personalBuffer = 20m -> netMargin = 20m (exact SAFE boundary)
    const safeBoundary = computeRiskFromMinutes({
      scheduledGapMin: 75,
      currentDelayMin: 10,
      stationTransferMin: 25,
      personalBufferMin: 20,
      fogSeverityMultiplier: 1.0,
    });
    expect(safeBoundary.effectiveBufferMin).toBe(40);
    expect(safeBoundary.netMarginMin).toBe(20);
    expect(safeBoundary.status).toBe("SAFE");

    // delay = 11m -> netMargin = 19m (WATCH boundary)
    const watchBoundary = computeRiskFromMinutes({
      scheduledGapMin: 75,
      currentDelayMin: 11,
      stationTransferMin: 25,
      personalBufferMin: 20,
    });
    expect(watchBoundary.effectiveBufferMin).toBe(39);
    expect(watchBoundary.netMarginMin).toBe(19);
    expect(watchBoundary.status).toBe("WATCH");

    // delay = 30m -> effectiveBuffer = 20m, netMargin = 0m (lower WATCH boundary)
    const zeroMargin = computeRiskFromMinutes({
      scheduledGapMin: 75,
      currentDelayMin: 30,
      stationTransferMin: 25,
      personalBufferMin: 20,
    });
    expect(zeroMargin.effectiveBufferMin).toBe(20);
    expect(zeroMargin.netMarginMin).toBe(0);
    expect(zeroMargin.status).toBe("WATCH");

    // delay = 31m -> netMargin = -1m (MISS_LIKELY boundary)
    const missBoundary = computeRiskFromMinutes({
      scheduledGapMin: 75,
      currentDelayMin: 31,
      stationTransferMin: 25,
      personalBufferMin: 20,
    });
    expect(missBoundary.netMarginMin).toBe(-1);
    expect(missBoundary.status).toBe("MISS_LIKELY");
  });

  it("amplifies riskScore for fog corridors while clamping within [0, 1]", () => {
    const lowFog = computeRiskFromMinutes({
      scheduledGapMin: 90,
      currentDelayMin: 50,
      stationTransferMin: 20,
      personalBufferMin: 15,
      fogSeverityMultiplier: 1.0,
    });
    const severeFog = computeRiskFromMinutes({
      scheduledGapMin: 90,
      currentDelayMin: 50,
      stationTransferMin: 20,
      personalBufferMin: 15,
      fogSeverityMultiplier: 1.25,
    });

    expect(severeFog.riskScore).toBeGreaterThan(lowFog.riskScore);
    expect(severeFog.riskScore).toBeLessThanOrEqual(1.0);
    expect(lowFog.riskScore).toBeGreaterThanOrEqual(0.0);
  });
});

describe("risk-engine: fail-safe SNS alert deduplication", () => {
  it("suppresses alerts when status is SAFE or WATCH", () => {
    const watchDecision = evaluateAlertDeduplication({
      tripId: "trip-1",
      previousStatus: "SAFE",
      nextStatus: "WATCH",
      currentDelayMin: 20,
      lastAlertDelayMin: null,
      lastAlertAt: null,
    });
    expect(watchDecision.shouldAlert).toBe(false);
  });

  it("fires SNS alert when transitioning into MISS_LIKELY", () => {
    const transitionDecision = evaluateAlertDeduplication({
      tripId: "trip-1",
      previousStatus: "WATCH",
      nextStatus: "MISS_LIKELY",
      currentDelayMin: 50,
      lastAlertDelayMin: null,
      lastAlertAt: null,
    });
    expect(transitionDecision.shouldAlert).toBe(true);
    expect(transitionDecision.deduplicationKey).toContain(
      "TRANSITION_MISS_LIKELY"
    );
  });

  it("suppresses repeated polls or <30m worsening after previous alert", () => {
    const repeatedPoll = evaluateAlertDeduplication({
      tripId: "trip-1",
      previousStatus: "MISS_LIKELY",
      nextStatus: "MISS_LIKELY",
      currentDelayMin: 50,
      lastAlertDelayMin: 50,
      lastAlertAt: "2026-12-19T01:00:00.000Z",
    });
    expect(repeatedPoll.shouldAlert).toBe(false);

    const minorWorsening = evaluateAlertDeduplication({
      tripId: "trip-1",
      previousStatus: "MISS_LIKELY",
      nextStatus: "MISS_LIKELY",
      currentDelayMin: 65,
      lastAlertDelayMin: 50,
      lastAlertAt: "2026-12-19T01:00:00.000Z",
    });
    expect(minorWorsening.shouldAlert).toBe(false);
  });

  it("fires escalation alert when delay worsens by >= 30 min", () => {
    const escalation = evaluateAlertDeduplication({
      tripId: "trip-1",
      previousStatus: "MISS_LIKELY",
      nextStatus: "MISS_LIKELY",
      currentDelayMin: 80,
      lastAlertDelayMin: 50,
      lastAlertAt: "2026-12-19T01:00:00.000Z",
    });
    expect(escalation.shouldAlert).toBe(true);
    expect(escalation.deduplicationKey).toContain("ESCALATION_30M");
  });
});

describe("risk-engine: fallback train picker", () => {
  const candidates: FallbackTrain[] = [
    {
      trainNumber: "15001",
      trainName: "Too Tight Express",
      fromCode: "MB",
      toCode: "DEC",
      scheduledDep: "2026-12-19T05:00:00+05:30", // only 30m after 04:30 (< 18+15=33m)
      scheduledArr: "2026-12-19T10:30:00+05:30",
      platform: "PF-02",
      seatClassSummary: "SL",
    },
    {
      trainNumber: "15909",
      trainName: "Avadh Assam Express",
      fromCode: "MB",
      toCode: "DEC",
      scheduledDep: "2026-12-19T05:35:00+05:30", // 65m after 04:30 (>= 33m)
      scheduledArr: "2026-12-19T11:20:00+05:30",
      platform: "PF-01",
      seatClassSummary: "2A / 3A",
    },
    {
      trainNumber: "12391",
      trainName: "Shramjeevi SF Express",
      fromCode: "MB",
      toCode: "DEC",
      scheduledDep: "2026-12-19T07:15:00+05:30",
      scheduledArr: "2026-12-19T12:40:00+05:30",
      platform: "PF-04",
      seatClassSummary: "3A",
    },
  ];

  it("selects the earliest candidate meeting >= stationTransferMin + 15m", () => {
    const picked = selectEarliestFallbackTrain(
      candidates,
      "2026-12-19T04:30:00+05:30",
      18
    );
    expect(picked).not.toBeNull();
    expect(picked?.trainNumber).toBe("15909");
    expect(picked?.arrivalAfterTransferMin).toBe(65);
    expect(picked?.connectionMarginMin).toBe(32);
  });

  it("returns null when no fallback departs after transfer + 15m", () => {
    const picked = selectEarliestFallbackTrain(
      candidates,
      "2026-12-19T08:00:00+05:30",
      18
    );
    expect(picked).toBeNull();
  });

  it("evaluates seeded Indian fog corridors with expected initial statuses", () => {
    const { trips, alertLog } = createSeedState();
    expect(trips).toHaveLength(3);
    expect(trips[0].evaluation.status).toBe("SAFE");
    expect(trips[0].evaluation.selectedFallback).toBeNull();

    expect(trips[1].evaluation.status).toBe("WATCH");
    expect(trips[1].evaluation.selectedFallback).toBeNull();

    expect(trips[2].evaluation.status).toBe("MISS_LIKELY");
    expect(trips[2].evaluation.selectedFallback?.trainNumber).toBe("15909");
    expect(alertLog).toHaveLength(1);

    // Simulating +45m on trip 0 transitions SAFE -> MISS_LIKELY and selects fallback
    const simulated = evaluateTripRisk(trips[0], trips[0].currentDelayMin + 45);
    expect(simulated.status).toBe("MISS_LIKELY");
    expect(simulated.selectedFallback?.trainNumber).toBe("12273");
    expect(alertLog[0].bodyPreview).toContain("separate tickets");
    expect(alertLog[0].bodyPreview).toContain("rebooking or cancellation");
    expect(alertLog[0].bodyPreview).toContain("check IRCTC rules");
    expect(alertLog[0].bodyPreview).toContain(
      "Times are approximate; confirm on NTES or the IRCTC app."
    );
    expect(trips.every((t) => t.timetableBasis === "approximate")).toBe(true);
  });

  it("anchors seeded demo dates to real fixed IST timetable cycles", () => {
    const refDate = new Date("2027-01-13T21:30:00.000Z"); // 03:00 IST on 2027-01-14
    const { trips } = createSeedState(refDate);
    expect(trips[0].leg1.trainNumber).toBe("12278");
    expect(trips[0].leg1.scheduledDep.startsWith("2027-01-14")).toBe(true);
    expect(trips[1].leg1.trainNumber).toBe("12305");
    expect(trips[1].leg1.scheduledDep).toBe("2027-01-13T14:05:00+05:30");
    expect(trips[1].leg1.scheduledArr).toBe("2027-01-14T04:45:00+05:30");
    expect(trips[1].leg2.trainNumber).toBe("12033");
    expect(trips[1].leg2.scheduledDep).toBe("2027-01-14T06:00:00+05:30");
    expect(trips[1].leg2.scheduledArr).toBe("2027-01-14T11:20:00+05:30");
    const rajdhaniDurationMin =
      (Date.parse(trips[1].leg1.scheduledArr) -
        Date.parse(trips[1].leg1.scheduledDep)) /
      60_000;
    expect(rajdhaniDurationMin).toBe(880);
    expect(trips[2].leg1.trainNumber).toBe("12229");
    expect(trips[2].leg1.scheduledDep).toBe("2027-01-13T22:00:00+05:30");
    expect(trips[2].leg1.scheduledArr).toBe("2027-01-14T03:25:00+05:30");
    for (const t of trips) {
      expect(Date.parse(t.leg2.scheduledDep)).toBeGreaterThan(refDate.getTime());
    }
  });
});
