import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_SNS_HOURLY_CAP,
  resetMemorySnsCapForTests,
} from "../dedupe-lock";
import { formatIstTime } from "../format";
import { buildFallbackIcs } from "../ics-export";
import { formatIstShort, getJourneyCycleId } from "../risk-engine";
import {
  getStoreSnapshot,
  pollAllViaEventBridge,
  reanchorScenarioClock,
  simulateTripDelay,
} from "../store";
import { buildTripCardViewModel } from "../trip-view-model";

vi.mock("../fog-weather", () => ({
  fetchAllCorridorJunctionWeather: vi.fn(async () => ({})),
}));

describe("store durability: audit-trail eviction, reset semantics, and publish cap", () => {
  beforeEach(() => {
    delete globalThis.__foglineMemoryStore;
    resetMemorySnsCapForTests();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("13+ polls do not evict lastSnsMessageId or break alertCount === alertLog parity", async () => {
    const sim = await simulateTripDelay({
      tripId: "trip-bbs-hwh-ndls",
      deltaMin: 50,
    });
    const issuedMsgId = sim.alertEntry?.snsMessageId;
    expect(issuedMsgId).toBeTruthy();
    expect(sim.trip.alertCount).toBe(1);

    // Run 15 consecutive EventBridge polls (> 12-entry auditTrail cap)
    for (let i = 0; i < 15; i += 1) {
      await pollAllViaEventBridge();
    }

    const snap = await getStoreSnapshot();
    const bbs = snap.trips.find((t) => t.id === "trip-bbs-hwh-ndls")!;
    expect(bbs.auditTrail.length).toBe(12);
    // Original SNS event is evicted from the 12-entry auditTrail, yet durable receipt persists
    expect(
      bbs.auditTrail.some((e) => e.detail.includes(issuedMsgId!))
    ).toBe(false);
    expect(bbs.lastSnsMessageId).toBe(issuedMsgId);
    expect(bbs.sentAlerts?.length).toBe(1);

    // Every trip's alertCount strictly equals its alertLog entry count
    for (const trip of snap.trips) {
      const tripAlerts = snap.alertLog.filter((a) => a.tripId === trip.id);
      expect(tripAlerts.length).toBe(trip.alertCount);
    }
    expect(
      snap.alertLog.find((a) => a.tripId === "trip-bbs-hwh-ndls")?.snsMessageId
    ).toBe(issuedMsgId);
  });

  it("reset clears dedupe cooldown state without deleting sent-alert history", async () => {
    const first = await simulateTripDelay({
      tripId: "trip-bbs-hwh-ndls",
      deltaMin: 50,
    });
    expect(first.trip.alertCount).toBe(1);
    const firstMsgId = first.alertEntry?.snsMessageId;
    expect(firstMsgId).toBeTruthy();

    const resetRes = await simulateTripDelay({
      tripId: "trip-bbs-hwh-ndls",
      reset: true,
    });
    expect(resetRes.trip.evaluation.status).toBe("SAFE");
    expect(resetRes.trip.currentDelayMin).toBe(5);
    expect(resetRes.trip.lastAlertAt).toBeNull();
    expect(resetRes.trip.lastAlertDelayMin).toBeNull();
    // Sent-alert history preserved across reset
    expect(resetRes.trip.alertCount).toBe(1);
    expect(resetRes.trip.sentAlerts?.length).toBe(1);
    expect(resetRes.trip.lastSnsMessageId).toBe(firstMsgId);

    const snapAfterReset = await getStoreSnapshot();
    const bbsAlerts = snapAfterReset.alertLog.filter(
      (a) => a.tripId === "trip-bbs-hwh-ndls"
    );
    expect(bbsAlerts.length).toBe(1);

    // Dedupe state was cleared, so a new surge fires a fresh alert cleanly
    const second = await simulateTripDelay({
      tripId: "trip-bbs-hwh-ndls",
      deltaMin: 50,
    });
    expect(second.alertEntry?.suppressed).toBe(false);
    expect(second.trip.alertCount).toBe(2);
    expect(second.trip.sentAlerts?.length).toBe(2);
  });

  it("blocks additional alert dispatches once hourly publish cap is reached", async () => {
    // Exhaust hourly publish cap via reset + re-trigger cycles on BBS
    for (let i = 0; i < DEFAULT_SNS_HOURLY_CAP; i += 1) {
      await simulateTripDelay({ tripId: "trip-bbs-hwh-ndls", reset: true });
      const res = await simulateTripDelay({
        tripId: "trip-bbs-hwh-ndls",
        deltaMin: 50,
      });
      expect(res.alertEntry?.suppressed).toBe(false);
    }

    await simulateTripDelay({ tripId: "trip-bbs-hwh-ndls", reset: true });
    const capped = await simulateTripDelay({
      tripId: "trip-bbs-hwh-ndls",
      deltaMin: 50,
    });
    expect(capped.alertEntry?.suppressed).toBe(true);
    expect(capped.alertEntry?.reason).toContain("CAP_EXCEEDED");
    expect(capped.trip.alertCount).toBe(DEFAULT_SNS_HOURLY_CAP);
  });

  it("keeps clock times consistent across stored trip, UI snapshot, and SNS email body", async () => {
    const sim = await simulateTripDelay({
      tripId: "trip-bbs-hwh-ndls",
      deltaMin: 50,
    });
    expect(sim.alertEntry?.suppressed).toBe(false);

    const snap = await getStoreSnapshot();
    const bbs = snap.trips.find((t) => t.id === "trip-bbs-hwh-ndls")!;
    const alert = snap.alertLog.find((a) => a.tripId === "trip-bbs-hwh-ndls")!;

    const projectedArrUi = formatIstTime(bbs.evaluation.projectedLeg1Arr);
    const projectedArrEmail = formatIstShort(bbs.evaluation.projectedLeg1Arr);
    expect(projectedArrUi).toBe(projectedArrEmail);
    expect(alert.bodyPreview).toContain(
      `Projected Arr (${bbs.leg1.toCode}): ${projectedArrUi}`
    );
    expect(alert.bodyPreview).toContain("separate booking");
    expect(alert.bodyPreview).toContain("check IRCTC rules");

    const fallback = bbs.evaluation.selectedFallback!;
    const fbDepUi = formatIstTime(fallback.scheduledDep);
    const fbDepEmail = formatIstShort(fallback.scheduledDep);
    expect(fbDepUi).toBe(fbDepEmail);
    expect(alert.bodyPreview).toContain(
      `Recommended Fallback: ${fallback.trainNumber} ${fallback.trainName} (Dep ${fbDepUi}`
    );
    expect(alert.bodyPreview).toContain("illustrative timetable");

    // Confirm .ics DTSTART matches fallback scheduledDep UTC ISO identically
    const ics = buildFallbackIcs({
      corridorLabel: bbs.corridorLabel,
      leg1TrainNumber: bbs.leg1.trainNumber,
      currentDelayMin: bbs.currentDelayMin,
      stationTransferMin: bbs.stationTransferMin,
      fallback,
    });
    const expectedDtStart = new Date(fallback.scheduledDep)
      .toISOString()
      .replace(/[-:]/g, "")
      .replace(/\.\d{3}Z$/, "Z");
    expect(ics).toContain(`DTSTART:${expectedDtStart}`);
    expect(ics).toContain("illustrative timetable");

    // Confirm UI view-model builds from the same stored trip times
    const vm = buildTripCardViewModel(bbs);
    expect(vm.scenarioTimeLabel).toContain(
      `Scenario fog event at ${formatIstTime(bbs.leg1.scheduledArr)} IST at ${bbs.leg1.toCode} (+${bbs.currentDelayMin}m, not now)`
    );
  });

  it("reloading snapshot twice does not shift persisted scenarioAnchoredAt or trip times until re-anchored", async () => {
    const snap1 = await getStoreSnapshot();
    const anchor1 = snap1.scenarioAnchoredAt;
    const cnbLeg2Dep1 = snap1.trips.find((t) => t.id === "trip-hwh-cnb-ndls")?.leg2.scheduledDep;

    // Simulate page reload + poll without owner re-anchor
    await pollAllViaEventBridge();
    const snap2 = await getStoreSnapshot();
    expect(snap2.scenarioAnchoredAt).toBe(anchor1);
    expect(
      snap2.trips.find((t) => t.id === "trip-hwh-cnb-ndls")?.leg2.scheduledDep
    ).toBe(cnbLeg2Dep1);

    // Owner explicit re-anchor updates scenarioAnchoredAt cleanly
    const later = new Date(Date.parse(anchor1) + 25 * 3600_000);
    const reanchored = await reanchorScenarioClock(later);
    expect(reanchored.scenarioAnchoredAt).toBe(later.toISOString());
    expect(reanchored.snapshot.scenarioAnchoredAt).toBe(later.toISOString());
  });

  it("handles clock rollovers across leg-1 dep, midnight IST, leg-1 arr, and leg-2 dep consistently", async () => {
    vi.useFakeTimers();
    // Anchor at 2026-12-19 21:00 IST (before 12229 Dep 22:00 IST, before midnight IST, before 12229 Arr 03:25, before 15014 Dep 04:20)
    const initialAnchor = new Date("2026-12-19T15:30:00.000Z"); // 21:00 IST Dec 19
    vi.setSystemTime(initialAnchor);
    await reanchorScenarioClock(initialAnchor);

    // Step 1: 21:00 IST -> before Leg 1 departure (12229 departs 22:00 IST)
    // Trigger alert on BBS before departure (12278 departs 08:40 next day) and verify LKO parity
    const bbsAlertSim = await simulateTripDelay({
      tripId: "trip-bbs-hwh-ndls",
      deltaMin: 50,
    });
    expect(bbsAlertSim.alertEntry?.suppressed).toBe(false);

    const stepTimes = [
      new Date("2026-12-19T17:00:00.000Z"), // 22:30 IST: after 12229 Dep (22:00), en route
      new Date("2026-12-19T18:45:00.000Z"), // 00:15 IST Dec 20: crossed midnight IST!
      new Date("2026-12-19T23:10:00.000Z"), // 04:40 IST Dec 20: past 12229 projected arrival (04:30 IST) -> connection window closed
      new Date("2026-12-20T00:45:00.000Z"), // 06:15 IST Dec 20: past 12033 Dep (06:00 IST) -> reanchor advances upcoming leg-2
    ];

    // Step A: Leg 1 en route (22:30 IST) and Midnight IST (00:15 IST) while keeping initial scenario anchor
    for (const t of stepTimes.slice(0, 2)) {
      vi.setSystemTime(t);
      await pollAllViaEventBridge();
      const snap = await getStoreSnapshot();

      const lko = snap.trips.find((x) => x.id === "trip-lko-mb-dec")!;
      const vmLko = buildTripCardViewModel(lko, t.getTime());
      expect(vmLko.legPhaseLabel).toBe("Leg 1 en route");
      expect(vmLko.isLeg1Arrived).toBe(false);

      const bbs = snap.trips.find((x) => x.id === "trip-bbs-hwh-ndls")!;
      expect(Date.parse(bbs.leg2.scheduledDep)).toBeGreaterThan(t.getTime());
      expect(bbs.lastAlertAt).toBeTruthy(); // dedupe state preserved

      // alertCount === alertLog parity across every trip
      for (const trip of snap.trips) {
        expect(
          snap.alertLog.filter((a) => a.tripId === trip.id).length
        ).toBe(trip.alertCount);
      }

      // Projected arrival consistency between API, email body, .ics, and UI view-model
      const bbsAlert = snap.alertLog.find(
        (a) => a.tripId === "trip-bbs-hwh-ndls"
      )!;
      expect(formatIstTime(bbs.evaluation.projectedLeg1Arr)).toBe(
        formatIstShort(bbs.evaluation.projectedLeg1Arr)
      );
      expect(bbsAlert.bodyPreview).toContain(
        `Projected Arr (${bbs.leg1.toCode}): ${formatIstTime(bbs.evaluation.projectedLeg1Arr)}`
      );
      const ics = buildFallbackIcs({
        corridorLabel: bbs.corridorLabel,
        leg1TrainNumber: bbs.leg1.trainNumber,
        currentDelayMin: bbs.currentDelayMin,
        stationTransferMin: bbs.stationTransferMin,
        fallback: bbs.evaluation.selectedFallback!,
      });
      const fbDep = bbs.evaluation.selectedFallback!.scheduledDep;
      expect(ics).toContain(
        `DTSTART:${new Date(fbDep).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z")}`
      );
    }

    // Step B: Crossed LKO Leg 1 projected arrival (04:40 IST > 04:30 IST) -> shows "Leg 1 arrived; connection window closed" and stops alerting
    const afterArrTime = stepTimes[2];
    vi.setSystemTime(afterArrTime);
    const snapAfterArr = await getStoreSnapshot();
    const lkoArrived = snapAfterArr.trips.find(
      (x) => x.id === "trip-lko-mb-dec"
    )!;
    const vmArrived = buildTripCardViewModel(
      lkoArrived,
      afterArrTime.getTime()
    );
    expect(vmArrived.legPhaseLabel).toBe(
      "Leg 1 arrived; connection window closed"
    );
    expect(vmArrived.isLeg1Arrived).toBe(true);

    const worseningAfterArrival = await simulateTripDelay({
      tripId: "trip-lko-mb-dec",
      deltaMin: 35,
    });
    expect(worseningAfterArrival.alertEntry?.suppressed).toBe(true);
    expect(worseningAfterArrival.alertEntry?.reason).toContain(
      "Leg 1 arrived; connection window closed"
    );
    expect(worseningAfterArrival.trip.alertCount).toBe(1); // no extra alert sent

    // Step C: Crossed Leg 2 departure (06:15 IST > 06:00 IST) -> re-anchoring puts every upcoming leg-2 scheduledDep strictly in the future
    const afterLeg2Dep = stepTimes[3];
    vi.setSystemTime(afterLeg2Dep);
    const reanchored = await reanchorScenarioClock(afterLeg2Dep);
    for (const trip of reanchored.snapshot.trips) {
      expect(Date.parse(trip.leg2.scheduledDep)).toBeGreaterThan(
        afterLeg2Dep.getTime()
      );
      expect(
        reanchored.snapshot.alertLog.filter((a) => a.tripId === trip.id)
          .length
      ).toBe(trip.alertCount);
    }
  });

  it("resets cooldown on daily cycle change while preserving history and enforcing once-per-cycle dedupe", async () => {
    vi.useFakeTimers();
    // Anchor on Cycle N (Dec 20 morning IST, before BBS 16:50 Leg 2 dep -> Leg 1 dep on Dec 20)
    const cycleNTime = new Date("2026-12-20T03:00:00.000Z"); // 08:30 IST Dec 20
    vi.setSystemTime(cycleNTime);
    await reanchorScenarioClock(cycleNTime);

    // (a) Fire alert in Cycle N on BBS with +50m fog delay
    const cycleNSim = await simulateTripDelay({
      tripId: "trip-bbs-hwh-ndls",
      deltaMin: 50,
    });
    expect(cycleNSim.alertEntry?.suppressed).toBe(false);
    const cycleNMsgId = cycleNSim.alertEntry?.snsMessageId;
    const cycleNId = getJourneyCycleId(cycleNSim.trip.leg1.scheduledDep);
    expect(cycleNMsgId).toBeTruthy();
    expect(cycleNSim.alertEntry?.cycleId).toBe(cycleNId);
    expect(cycleNSim.alertEntry?.deduplicationKey).toContain(cycleNId);

    // (b) Repeated polls inside Cycle N must NOT send additional alerts
    await pollAllViaEventBridge();
    await pollAllViaEventBridge();
    const afterCycleNPolls = await getStoreSnapshot();
    const bbsCycleN = afterCycleNPolls.trips.find(
      (t) => t.id === "trip-bbs-hwh-ndls"
    )!;
    expect(bbsCycleN.alertCount).toBe(1);

    // Roll clock forward cleanly past Cycle N Leg 2 dep (16:50 IST Dec 20 -> now Dec 20 18:00 IST)
    // Re-anchoring places BBS into Cycle N+1 (Dec 21) with the exact same +55m delay intact
    const cycleNPlus1Time = new Date("2026-12-20T12:30:00.000Z"); // 18:00 IST Dec 20
    vi.setSystemTime(cycleNPlus1Time);
    const rolled = await reanchorScenarioClock(cycleNPlus1Time);
    const bbsRolled = rolled.snapshot.trips.find(
      (t) => t.id === "trip-bbs-hwh-ndls"
    )!;
    const cycleNPlus1Id = getJourneyCycleId(bbsRolled.leg1.scheduledDep);
    expect(cycleNPlus1Id).not.toBe(cycleNId);
    expect(bbsRolled.lastAlertAt).toBeNull();
    expect(bbsRolled.lastAlertDelayMin).toBeNull();
    expect(bbsRolled.alertCount).toBe(1); // history preserved across cycle boundary

    // First poll in Cycle N+1 fires exactly ONE new alert for the same delay
    await pollAllViaEventBridge();
    // Second and third polls in Cycle N+1 are deduplicated
    await pollAllViaEventBridge();
    await pollAllViaEventBridge();

    const finalSnap = await getStoreSnapshot();
    const bbsFinal = finalSnap.trips.find(
      (t) => t.id === "trip-bbs-hwh-ndls"
    )!;
    expect(bbsFinal.alertCount).toBe(2);

    // (c) Parity alertCount === alertLog entries holds per trip and in total
    let totalAlertCount = 0;
    for (const trip of finalSnap.trips) {
      totalAlertCount += trip.alertCount;
      expect(
        finalSnap.alertLog.filter((a) => a.tripId === trip.id).length
      ).toBe(trip.alertCount);
    }
    expect(finalSnap.alertLog.length).toBe(totalAlertCount);

    // (d) Previous cycle's MessageId and new cycle's MessageId are both present in alertLog
    const bbsAlerts = finalSnap.alertLog.filter(
      (a) => a.tripId === "trip-bbs-hwh-ndls"
    );
    expect(bbsAlerts.map((a) => a.snsMessageId)).toContain(cycleNMsgId);
    expect(new Set(bbsAlerts.map((a) => a.cycleId))).toEqual(
      new Set([cycleNId, cycleNPlus1Id])
    );
    expect(new Set(bbsAlerts.map((a) => a.snsMessageId)).size).toBe(2);
  });

  it("same-cycle reanchor preserves alertCount, alertLog, and cooldown without enabling duplicate alerts", async () => {
    vi.useFakeTimers();
    const anchor1 = new Date("2026-12-20T03:00:00.000Z"); // 08:30 IST Dec 20
    vi.setSystemTime(anchor1);
    await reanchorScenarioClock(anchor1);

    const sim = await simulateTripDelay({
      tripId: "trip-bbs-hwh-ndls",
      deltaMin: 50,
    });
    expect(sim.alertEntry?.suppressed).toBe(false);
    const snapBefore = await getStoreSnapshot();
    const totalAlertsBefore = snapBefore.alertLog.length;
    const bbsBefore = snapBefore.trips.find((t) => t.id === "trip-bbs-hwh-ndls")!;
    expect(bbsBefore.alertCount).toBe(1);

    // Re-anchor 30 minutes later inside the SAME daily cycle
    const anchor2 = new Date("2026-12-20T03:30:00.000Z"); // 09:00 IST Dec 20
    vi.setSystemTime(anchor2);
    const reanchored = await reanchorScenarioClock(anchor2);
    expect(reanchored.snapshot.alertLog.length).toBe(totalAlertsBefore);
    const bbsAfter = reanchored.snapshot.trips.find(
      (t) => t.id === "trip-bbs-hwh-ndls"
    )!;
    expect(bbsAfter.alertCount).toBe(1);
    expect(bbsAfter.lastAlertAt).toBe(bbsBefore.lastAlertAt);
    expect(bbsAfter.lastAlertDelayMin).toBe(bbsBefore.lastAlertDelayMin);

    // Polling immediately after same-cycle reanchor must NOT fire a duplicate alert
    const pollAfter = await pollAllViaEventBridge();
    const bbsPostPoll = pollAfter.snapshot.trips.find(
      (t) => t.id === "trip-bbs-hwh-ndls"
    )!;
    expect(bbsPostPoll.alertCount).toBe(1);
    expect(pollAfter.snapshot.alertLog.length).toBe(totalAlertsBefore);
  });
});
