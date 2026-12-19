import {
  buildSnsAlertPayload,
  evaluateAlertDeduplication,
  evaluateTripRisk,
  FOG_MULTIPLIER_BY_LEVEL,
} from "./risk-engine";
import type { AlertDispatchRecord, TripRecord } from "./types";

const IST_OFFSET_MS = 330 * 60_000;
const MIN_MS = 60_000;
const ANCHOR_WINDOW_MS = 30 * MIN_MS;

/**
 * Format an ISO-8601 +05:30 timestamp relative to `referenceNow + offsetMinutes`
 * (snapped to server-side 30-min intervals) so UI, API, and SNS emails match identically.
 */
export function buildRelativeOffsetIstIso(
  offsetMinutes: number,
  referenceNow: Date = new Date()
): string {
  const anchorMs =
    Math.floor(referenceNow.getTime() / ANCHOR_WINDOW_MS) * ANCHOR_WINDOW_MS;
  const shifted = new Date(anchorMs + offsetMinutes * MIN_MS + IST_OFFSET_MS);
  const pad = (n: number) => String(n).padStart(2, "0");
  const year = shifted.getUTCFullYear();
  const month = pad(shifted.getUTCMonth() + 1);
  const day = pad(shifted.getUTCDate());
  const hour = pad(shifted.getUTCHours());
  const minute = pad(shifted.getUTCMinutes());
  return `${year}-${month}-${day}T${hour}:${minute}:00+05:30`;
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
      leg1Dep: buildRelativeOffsetIstIso(-325, referenceNow),
      leg1Arr: buildRelativeOffsetIstIso(90, referenceNow),
      leg2Dep: buildRelativeOffsetIstIso(165, referenceNow),
      leg2Arr: buildRelativeOffsetIstIso(1200, referenceNow),
      fallbacks: [
        {
          dep: buildRelativeOffsetIstIso(220, referenceNow),
          arr: buildRelativeOffsetIstIso(1280, referenceNow),
        },
        {
          dep: buildRelativeOffsetIstIso(330, referenceNow),
          arr: buildRelativeOffsetIstIso(1650, referenceNow),
        },
        {
          dep: buildRelativeOffsetIstIso(470, referenceNow),
          arr: buildRelativeOffsetIstIso(1850, referenceNow),
        },
      ],
    },
    "trip-hwh-cnb-ndls": {
      leg1Dep: buildRelativeOffsetIstIso(-560, referenceNow),
      leg1Arr: buildRelativeOffsetIstIso(60, referenceNow),
      leg2Dep: buildRelativeOffsetIstIso(155, referenceNow),
      leg2Arr: buildRelativeOffsetIstIso(475, referenceNow),
      fallbacks: [
        {
          dep: buildRelativeOffsetIstIso(240, referenceNow),
          arr: buildRelativeOffsetIstIso(675, referenceNow),
        },
        {
          dep: buildRelativeOffsetIstIso(325, referenceNow),
          arr: buildRelativeOffsetIstIso(750, referenceNow),
        },
        {
          dep: buildRelativeOffsetIstIso(460, referenceNow),
          arr: buildRelativeOffsetIstIso(900, referenceNow),
        },
      ],
    },
    "trip-lko-mb-dec": {
      leg1Dep: buildRelativeOffsetIstIso(-280, referenceNow),
      leg1Arr: buildRelativeOffsetIstIso(45, referenceNow),
      leg2Dep: buildRelativeOffsetIstIso(100, referenceNow),
      leg2Arr: buildRelativeOffsetIstIso(455, referenceNow),
      fallbacks: [
        {
          dep: buildRelativeOffsetIstIso(175, referenceNow),
          arr: buildRelativeOffsetIstIso(520, referenceNow),
        },
        {
          dep: buildRelativeOffsetIstIso(275, referenceNow),
          arr: buildRelativeOffsetIstIso(600, referenceNow),
        },
        {
          dep: buildRelativeOffsetIstIso(360, referenceNow),
          arr: buildRelativeOffsetIstIso(690, referenceNow),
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
      baselineDelayMin: 45,
      currentDelayMin: 45,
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
          trainNumber: "12391",
          trainName: "Shramjeevi SF Express",
          fromCode: "MB",
          toCode: "DEC",
          scheduledDep: schedules["trip-lko-mb-dec"].fallbacks[1].dep,
          scheduledArr: schedules["trip-lko-mb-dec"].fallbacks[1].arr,
          platform: "PF-04",
          seatClassSummary: "3A / SL Available (illustrative)",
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
