import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  computeJudgeReplayEvaluation,
  pickJudgeReplayTrip,
  pickLatestRealAlert,
} from "../judge-replay";
import { evaluateTripRisk, selectEarliestFallbackTrain } from "../risk-engine";
import { createSeedState } from "../sample-routes";
import type { AlertDispatchRecord, StoreSnapshot } from "../types";

function makeSnapshot(): StoreSnapshot {
  const seeded = createSeedState(new Date("2026-12-20T03:00:00.000Z"));
  return {
    mode: "AWS LIVE",
    region: "ap-southeast-2",
    count: seeded.trips.length,
    trips: seeded.trips,
    alertLog: seeded.alertLog,
    scenarioAnchoredAt: "2026-12-20T03:00:00.000Z",
    lastPolledAt: "2026-12-20T03:00:00.000Z",
  };
}

describe("judge-replay: read-only BBS -> HWH -> NDLS verification", () => {
  it("matches risk-engine.ts outputs across SAFE (+5m) -> WATCH (+20m) -> MISS_LIKELY (+65m) and picks fallback 12273", () => {
    const trip = pickJudgeReplayTrip(makeSnapshot());
    expect(trip.id).toBe("trip-bbs-hwh-ndls");

    for (const delay of [5, 20, 65]) {
      const replay = computeJudgeReplayEvaluation(trip, delay);
      const engineEval = evaluateTripRisk(trip, delay);
      expect(replay.evaluation).toEqual(engineEval);

      const expectedFallback =
        engineEval.status === "MISS_LIKELY"
          ? selectEarliestFallbackTrain(
              trip.candidateFallbacks,
              engineEval.projectedLeg1Arr,
              trip.stationTransferMin,
              trip.personalBufferMin
            )
          : null;
      expect(replay.evaluation.selectedFallback).toEqual(expectedFallback);
    }

    expect(computeJudgeReplayEvaluation(trip, 5).evaluation.status).toBe("SAFE");
    expect(computeJudgeReplayEvaluation(trip, 20).evaluation.status).toBe("WATCH");
    const missReplay = computeJudgeReplayEvaluation(trip, 65);
    expect(missReplay.evaluation.status).toBe("MISS_LIKELY");
    expect(missReplay.evaluation.selectedFallback?.trainNumber).toBe("12273");
    expect(missReplay.evaluation.selectedFallback?.connectionMarginMin).toBe(20);
  });

  it("shows Live weather unavailable cleanly when Open-Meteo is absent and hides DEMO_SEED fixtures in alert picker", () => {
    const snap = makeSnapshot();
    const trip = pickJudgeReplayTrip(snap);
    const noWeatherReplay = computeJudgeReplayEvaluation(
      { ...trip, liveWeather: undefined },
      20
    );
    expect(noWeatherReplay.liveWeatherAvailable).toBe(false);
    expect(noWeatherReplay.liveWeatherLabel).toBe("Live weather unavailable");
    expect(noWeatherReplay.scenarioContextLabel).toContain(
      "Scenario fog event placed on the timetable"
    );

    expect(pickLatestRealAlert(snap.alertLog, trip.id)).toBeNull();
    const realEntry: AlertDispatchRecord = {
      ...snap.alertLog[0],
      id: "sns-real-1",
      tripId: trip.id,
      transport: "AWS SNS",
      isSeeded: false,
      suppressed: false,
      snsMessageId: "real-msg-123",
    };
    expect(pickLatestRealAlert([realEntry, ...snap.alertLog], trip.id)?.snsMessageId).toBe(
      "real-msg-123"
    );
  });

  it("enforces strictly read-only GET fetches in /judge page and JudgeReplayView component", () => {
    const viewSource = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/JudgeReplayView.tsx"),
      "utf8"
    );
    const pageSource = fs.readFileSync(
      path.resolve(process.cwd(), "src/app/judge/page.tsx"),
      "utf8"
    );

    const combined = `${pageSource}\n${viewSource}`;
    expect(combined).not.toMatch(/\b(POST|PUT|DELETE|PATCH)\b/);
    expect(combined).not.toMatch(/\/api\/(poll|simulate|reanchor|webhook|ingest)/);
    expect(combined).not.toContain("mintUiActionToken");
    expect(combined).toContain('method: "GET"');
  });
});
