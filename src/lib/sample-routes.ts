import {
  buildSnsAlertPayload,
  evaluateAlertDeduplication,
  evaluateTripRisk,
  FOG_MULTIPLIER_BY_LEVEL,
} from "./risk-engine";
import type { AlertDispatchRecord, TripRecord } from "./types";

const IST_OFFSET_MS = 330 * 60_000;
const MIN_MS = 60_000;
const DAY_MS = 24 * 60 * MIN_MS;

function formatIstIsoFromUtcMs(utcMs: number): string {
  const shifted = new Date(utcMs + IST_OFFSET_MS);
  const pad = (n: number) => String(n).padStart(2, "0");
  const year = shifted.getUTCFullYear();
  const month = pad(shifted.getUTCMonth() + 1);
  const day = pad(shifted.getUTCDate());
  const hour = pad(shifted.getUTCHours());
  const minute = pad(shifted.getUTCMinutes());
  return `${year}-${month}-${day}T${hour}:${minute}:00+05:30`;
}

/**
 * Anchor a corridor on fixed real IST clock times (the earliest upcoming daily
 * departure cycle where leg2ScheduledDep > referenceNow) so schedules never
 * slide unpredictably and morning trains always stay in the morning.
 */
function buildFixedCycleIstIso(
  leg2HourIst: number,
  leg2MinuteIst: number,
  offsetFromLeg2DepMin: number,
  referenceNow: Date = new Date()
): string {
  const refIst = new Date(referenceNow.getTime() + IST_OFFSET_MS);
  let leg2UtcMs =
    Date.UTC(
      refIst.getUTCFullYear(),
      refIst.getUTCMonth(),
      refIst.getUTCDate(),
      leg2HourIst,
      leg2MinuteIst,
      0
    ) - IST_OFFSET_MS;

  if (leg2UtcMs <= referenceNow.getTime()) {
    leg2UtcMs += DAY_MS;
  }

  return formatIstIsoFromUtcMs(leg2UtcMs + offsetFromLeg2DepMin * MIN_MS);
}

/**
 * Format an ISO-8601 +05:30 timestamp relative to `referenceNow + offsetMinutes`
 * (retained for compatibility with custom helper callers).
 */
export function buildRelativeOffsetIstIso(
  offsetMinutes: number,
  referenceNow: Date = new Date()
): string {
  return formatIstIsoFromUtcMs(referenceNow.getTime() + offsetMinutes * MIN_MS);
}

export function getSeedScheduleMap(
  referenceNow: Date = new Date()
): Record<
  string,
  {
    leg1Dep: string;
    leg1Arr: string;
    leg2Dep: string;
    leg2Arr: string;
    fallbacks: Array<{ dep: string; arr: string }>;
  }
> {
  return {
    "trip-bbs-hwh-ndls": {
      // 12278 scenario 08:40 -> 15:35 connecting to real 12301 Howrah Rajdhani 16:50 -> 10:05 (+1)
      leg1Dep: buildFixedCycleIstIso(16, 50, -490, referenceNow),
      leg1Arr: buildFixedCycleIstIso(16, 50, -75, referenceNow),
      leg2Dep: buildFixedCycleIstIso(16, 50, 0, referenceNow),
      leg2Arr: buildFixedCycleIstIso(16, 50, 1035, referenceNow),
      fallbacks: [
        {
          dep: buildFixedCycleIstIso(16, 50, 55, referenceNow),
          arr: buildFixedCycleIstIso(16, 50, 1115, referenceNow),
        },
        {
          dep: buildFixedCycleIstIso(16, 50, 165, referenceNow),
          arr: buildFixedCycleIstIso(16, 50, 1485, referenceNow),
        },
        {
          dep: buildFixedCycleIstIso(16, 50, 305, referenceNow),
          arr: buildFixedCycleIstIso(16, 50, 1685, referenceNow),
        },
      ],
    },
    "trip-hwh-cnb-ndls": {
      // Verbatim real IRCTC overnight pairing: 12305 (HWH 14:05 -> CNB 04:45) -> 12033 (CNB 06:00 -> NDLS 11:20)
      leg1Dep: buildFixedCycleIstIso(6, 0, -955, referenceNow),
      leg1Arr: buildFixedCycleIstIso(6, 0, -75, referenceNow),
      leg2Dep: buildFixedCycleIstIso(6, 0, 0, referenceNow),
      leg2Arr: buildFixedCycleIstIso(6, 0, 320, referenceNow),
      fallbacks: [
        {
          // Real 12419 Gomti Express: CNB 07:36 -> NDLS 15:00
          dep: buildFixedCycleIstIso(6, 0, 96, referenceNow),
          arr: buildFixedCycleIstIso(6, 0, 540, referenceNow),
        },
        {
          // Real 12553 Vaishali SF Exp: CNB 23:55 -> NDLS 06:45 (+1)
          dep: buildFixedCycleIstIso(6, 0, 1075, referenceNow),
          arr: buildFixedCycleIstIso(6, 0, 1485, referenceNow),
        },
        {
          dep: buildFixedCycleIstIso(6, 0, 1230, referenceNow),
          arr: buildFixedCycleIstIso(6, 0, 1650, referenceNow),
        },
      ],
    },
    "trip-lko-mb-dec": {
      // Real 12229 Lucknow Mail (LKO 22:00 -> MB 03:25) -> 15014 (04:20 replay window) -> fallbacks 15909 / real 14311 (08:08 -> 12:23)
      leg1Dep: buildFixedCycleIstIso(4, 20, -380, referenceNow),
      leg1Arr: buildFixedCycleIstIso(4, 20, -55, referenceNow),
      leg2Dep: buildFixedCycleIstIso(4, 20, 0, referenceNow),
      leg2Arr: buildFixedCycleIstIso(4, 20, 265, referenceNow),
      fallbacks: [
        {
          dep: buildFixedCycleIstIso(4, 20, 75, referenceNow),
          arr: buildFixedCycleIstIso(4, 20, 420, referenceNow),
        },
        {
          // Real 14311 Ala Hazrat Express: MB 08:08 -> DEC 12:23
          dep: buildFixedCycleIstIso(4, 20, 228, referenceNow),
          arr: buildFixedCycleIstIso(4, 20, 483, referenceNow),
        },
        {
          dep: buildFixedCycleIstIso(4, 20, 295, referenceNow),
          arr: buildFixedCycleIstIso(4, 20, 625, referenceNow),
        },
      ],
    },
  };
}

export function createSeedState(referenceNow: Date = new Date()): {
  trips: TripRecord[];
  alertLog: AlertDispatchRecord[];
} {
  const seedTimestamp = referenceNow.toISOString();
  const schedules = getSeedScheduleMap(referenceNow);

  const rawTrips: Array<
    Omit<TripRecord, "evaluation" | "auditTrail" | "updatedAt">
  > = [
    {
      id: "trip-bbs-hwh-ndls",
      corridorLabel: "BBS → HWH → NDLS",
      corridorTag: "[Scenario] EAST COAST → EASTERN RLY · HOWRAH GATEWAY",
      fogCorridorLevel: "MODERATE",
      fogSeverityMultiplier: FOG_MULTIPLIER_BY_LEVEL.MODERATE,
      leg1: {
        trainNumber: "12278",
        trainName: "Puri–HWH Shatabdi Exp",
        fromCode: "BBS",
        fromName: "Bhubaneswar",
        toCode: "HWH",
        toName: "Howrah Jn",
        scheduledDep: schedules["trip-bbs-hwh-ndls"].leg1Dep,
        scheduledArr: schedules["trip-bbs-hwh-ndls"].leg1Arr,
        platform: "PF-09",
      },
      leg2: {
        trainNumber: "12301",
        trainName: "Howrah Rajdhani",
        fromCode: "HWH",
        fromName: "Howrah Jn",
        toCode: "NDLS",
        toName: "New Delhi",
        scheduledDep: schedules["trip-bbs-hwh-ndls"].leg2Dep,
        scheduledArr: schedules["trip-bbs-hwh-ndls"].leg2Arr,
        platform: "PF-09",
      },
      stationTransferMin: 25,
      personalBufferMin: 20,
      baselineDelayMin: 5,
      currentDelayMin: 5,
      alertEmail: "(configured sandbox SNS recipient)",
      lastAlertAt: null,
      lastAlertDelayMin: null,
      alertCount: 0,
      candidateFallbacks: [
        {
          trainNumber: "12273",
          trainName: "Howrah–NDLS Duronto Exp",
          fromCode: "HWH",
          toCode: "NDLS",
          scheduledDep: schedules["trip-bbs-hwh-ndls"].fallbacks[0].dep,
          scheduledArr: schedules["trip-bbs-hwh-ndls"].fallbacks[0].arr,
          platform: "PF-08",
          seatClassSummary: "2A / 3A Available (illustrative)",
        },
        {
          trainNumber: "12303",
          trainName: "Poorva Express",
          fromCode: "HWH",
          toCode: "NDLS",
          scheduledDep: schedules["trip-bbs-hwh-ndls"].fallbacks[1].dep,
          scheduledArr: schedules["trip-bbs-hwh-ndls"].fallbacks[1].arr,
          platform: "PF-11",
          seatClassSummary: "3A / SL RAC (illustrative)",
        },
        {
          trainNumber: "12311",
          trainName: "Netaji Express",
          fromCode: "HWH",
          toCode: "NDLS",
          scheduledDep: schedules["trip-bbs-hwh-ndls"].fallbacks[2].dep,
          scheduledArr: schedules["trip-bbs-hwh-ndls"].fallbacks[2].arr,
          platform: "PF-14",
          seatClassSummary: "2A / 3A / SL (illustrative)",
        },
      ],
    },
    {
      id: "trip-hwh-cnb-ndls",
      corridorLabel: "HWH → CNB → NDLS",
      corridorTag: "[Scenario] NORTH CENTRAL RLY · KANPUR INDO-GANGETIC FOG",
      fogCorridorLevel: "SEVERE",
      fogSeverityMultiplier: FOG_MULTIPLIER_BY_LEVEL.SEVERE,
      leg1: {
        trainNumber: "12305",
        trainName: "Howrah–NDLS Rajdhani",
        fromCode: "HWH",
        fromName: "Howrah Jn",
        toCode: "CNB",
        toName: "Kanpur Central",
        scheduledDep: schedules["trip-hwh-cnb-ndls"].leg1Dep,
        scheduledArr: schedules["trip-hwh-cnb-ndls"].leg1Arr,
        platform: "PF-02",
      },
      leg2: {
        trainNumber: "12033",
        trainName: "Kanpur–NDLS Shatabdi Exp",
        fromCode: "CNB",
        fromName: "Kanpur Central",
        toCode: "NDLS",
        toName: "New Delhi",
        scheduledDep: schedules["trip-hwh-cnb-ndls"].leg2Dep,
        scheduledArr: schedules["trip-hwh-cnb-ndls"].leg2Arr,
        platform: "PF-01",
      },
      stationTransferMin: 20,
      personalBufferMin: 15,
      baselineDelayMin: 30,
      currentDelayMin: 30,
      alertEmail: "(configured sandbox SNS recipient)",
      lastAlertAt: null,
      lastAlertDelayMin: null,
      alertCount: 0,
      candidateFallbacks: [
        {
          trainNumber: "12419",
          trainName: "Gomti Express",
          fromCode: "CNB",
          toCode: "NDLS",
          scheduledDep: schedules["trip-hwh-cnb-ndls"].fallbacks[0].dep,
          scheduledArr: schedules["trip-hwh-cnb-ndls"].fallbacks[0].arr,
          platform: "PF-04",
          seatClassSummary: "CC / 2S Available (illustrative)",
        },
        {
          trainNumber: "12553",
          trainName: "Vaishali SF Express",
          fromCode: "CNB",
          toCode: "NDLS",
          scheduledDep: schedules["trip-hwh-cnb-ndls"].fallbacks[1].dep,
          scheduledArr: schedules["trip-hwh-cnb-ndls"].fallbacks[1].arr,
          platform: "PF-05",
          seatClassSummary: "3A / SL Available (illustrative)",
        },
        {
          trainNumber: "12561",
          trainName: "Swatantrata Senani Exp",
          fromCode: "CNB",
          toCode: "NDLS",
          scheduledDep: schedules["trip-hwh-cnb-ndls"].fallbacks[2].dep,
          scheduledArr: schedules["trip-hwh-cnb-ndls"].fallbacks[2].arr,
          platform: "PF-03",
          seatClassSummary: "2A / 3A Available (illustrative)",
        },
      ],
    },
    {
      id: "trip-lko-mb-dec",
      corridorLabel: "LKO → MB → DEC",
      corridorTag: "[Scenario] NORTHERN RLY · MORADABAD TERAI FOG (< 50M)",
      fogCorridorLevel: "SEVERE",
      fogSeverityMultiplier: FOG_MULTIPLIER_BY_LEVEL.SEVERE,
      leg1: {
        trainNumber: "12229",
        trainName: "Lucknow Mail",
        fromCode: "LKO",
        fromName: "Lucknow Charbagh",
        toCode: "MB",
        toName: "Moradabad Jn",
        scheduledDep: schedules["trip-lko-mb-dec"].leg1Dep,
        scheduledArr: schedules["trip-lko-mb-dec"].leg1Arr,
        platform: "PF-03",
      },
      leg2: {
        trainNumber: "15014",
        trainName: "Ranikhet Exp",
        fromCode: "MB",
        fromName: "Moradabad Jn",
        toCode: "DEC",
        toName: "Delhi Cantt",
        scheduledDep: schedules["trip-lko-mb-dec"].leg2Dep,
        scheduledArr: schedules["trip-lko-mb-dec"].leg2Arr,
        platform: "PF-02",
      },
      stationTransferMin: 18,
      personalBufferMin: 15,
      baselineDelayMin: 65,
      currentDelayMin: 65,
      alertEmail: "(configured sandbox SNS recipient)",
      lastAlertAt: seedTimestamp,
      lastAlertDelayMin: 65,
      alertCount: 1,
      candidateFallbacks: [
        {
          trainNumber: "15909",
          trainName: "Avadh Assam Express",
          fromCode: "MB",
          toCode: "DEC",
          scheduledDep: schedules["trip-lko-mb-dec"].fallbacks[0].dep,
          scheduledArr: schedules["trip-lko-mb-dec"].fallbacks[0].arr,
          platform: "PF-01",
          seatClassSummary: "2A / 3A / SL Available (illustrative)",
        },
        {
          trainNumber: "14311",
          trainName: "Ala Hazrat Express",
          fromCode: "MB",
          toCode: "DEC",
          scheduledDep: schedules["trip-lko-mb-dec"].fallbacks[1].dep,
          scheduledArr: schedules["trip-lko-mb-dec"].fallbacks[1].arr,
          platform: "PF-04",
          seatClassSummary: "2A / 3A / SL Available (illustrative)",
        },
        {
          trainNumber: "14207",
          trainName: "Padmavat Express",
          fromCode: "MB",
          toCode: "DEC",
          scheduledDep: schedules["trip-lko-mb-dec"].fallbacks[2].dep,
          scheduledArr: schedules["trip-lko-mb-dec"].fallbacks[2].arr,
          platform: "PF-02",
          seatClassSummary: "2A / 3A Available (illustrative)",
        },
      ],
    },
  ];

  const alertLog: AlertDispatchRecord[] = [];
  const trips: TripRecord[] = rawTrips.map((raw) => {
    const evaluation = evaluateTripRisk(raw, raw.currentDelayMin);
    const auditTrail: TripRecord["auditTrail"] = [
      {
        id: `evt-seed-eb-${raw.id}`,
        timestamp: seedTimestamp,
        source: "EventBridge",
        action: "Scheduled 5m Fog Poll",
        detail: `Evaluated ${raw.leg1.trainNumber} -> ${raw.leg2.trainNumber} (+${raw.currentDelayMin}m delay)`,
        status: "OK",
      },
      {
        id: `evt-seed-ddb-${raw.id}`,
        timestamp: seedTimestamp,
        source: "DynamoDB",
        action: "PutItem FoglineTrips",
        detail: `netMargin=${evaluation.netMarginMin}m, riskScore=${evaluation.riskScore.toFixed(2)}, status=${evaluation.status}`,
        status: evaluation.status === "MISS_LIKELY" ? "ALERT" : "OK",
      },
    ];

    const record: TripRecord = {
      ...raw,
      evaluation,
      auditTrail,
      lastEvaluatedAt: seedTimestamp,
      updatedAt: seedTimestamp,
    };

    if (evaluation.status === "MISS_LIKELY") {
      const decision = evaluateAlertDeduplication({
        tripId: record.id,
        previousStatus: "WATCH",
        nextStatus: "MISS_LIKELY",
        currentDelayMin: record.currentDelayMin,
        lastAlertDelayMin: null,
        lastAlertAt: null,
      });
      const alertRecord = buildSnsAlertPayload({
        trip: record,
        evaluation,
        decision,
        previousStatus: "WATCH",
        transport: "DEMO_SEED",
        nowIso: seedTimestamp,
      });
      alertRecord.isSeeded = true;
      alertRecord.dedupeMethod = "DEMO_SEED · baseline fixture";
      alertLog.push(alertRecord);
      record.sentAlerts = [alertRecord];
      record.auditTrail.unshift({
        id: `evt-seed-sns-${raw.id}`,
        timestamp: seedTimestamp,
        source: "SNS",
        action: "DEMO_SEED Alert Fixture",
        detail: `Baseline fixture ${decision.deduplicationKey} -> Fallback ${evaluation.selectedFallback?.trainNumber ?? "NONE"}`,
        status: "ALERT",
      });
    }

    return record;
  });

  return { trips, alertLog };
}
