import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_SNS_HOURLY_CAP,
  resetMemorySnsCapForTests,
} from "../dedupe-lock";
import { formatIstTime } from "../format";
import { buildFallbackIcs } from "../ics-export";
import { formatIstShort } from "../risk-engine";
import {
  getStoreSnapshot,
  pollAllViaEventBridge,
  reanchorScenarioClock,
  simulateTripDelay,
} from "../store";

vi.mock("../fog-weather", () => ({
  fetchAllCorridorJunctionWeather: vi.fn(async () => ({})),
}));

describe("store durability: audit-trail eviction, reset semantics, and publish cap", () => {
  beforeEach(() => {
    delete globalThis.__foglineMemoryStore;
    resetMemorySnsCapForTests();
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
});
