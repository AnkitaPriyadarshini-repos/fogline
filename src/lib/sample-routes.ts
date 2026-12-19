import {
  buildSnsAlertPayload,
  evaluateAlertDeduplication,
  evaluateTripRisk,
  FOG_MULTIPLIER_BY_LEVEL,
} from "./risk-engine";
import type { AlertDispatchRecord, TripRecord } from "./types";

const SEED_TIMESTAMP = "2026-12-18T14:50:00.000Z";

export function createSeedState(): {
  trips: TripRecord[];
  alertLog: AlertDispatchRecord[];
} {
  const rawTrips: Array<
    Omit<TripRecord, "evaluation" | "auditTrail" | "updatedAt">
  > = [
    {
      id: "trip-bbs-hwh-ndls",
      corridorLabel: "BBS → HWH → NDLS",
      corridorTag: "EAST COAST → EASTERN RLY · HOWRAH GATEWAY",
      fogCorridorLevel: "MODERATE",
      fogSeverityMultiplier: FOG_MULTIPLIER_BY_LEVEL.MODERATE,
      leg1: {
        trainNumber: "12802",
        trainName: "Purushottam Exp",
        fromCode: "BBS",
        fromName: "Bhubaneswar",
        toCode: "HWH",
        toName: "Howrah Jn",
        scheduledDep: "2026-12-19T06:20:00+05:30",
        scheduledArr: "2026-12-19T15:35:00+05:30",
        platform: "PF-09",
      },
      leg2: {
        trainNumber: "12301",
        trainName: "Howrah Rajdhani",
        fromCode: "HWH",
        fromName: "Howrah Jn",
        toCode: "NDLS",
        toName: "New Delhi",
        scheduledDep: "2026-12-19T16:50:00+05:30",
        scheduledArr: "2026-12-20T10:05:00+05:30",
        platform: "PF-09",
      },
      stationTransferMin: 25,
      personalBufferMin: 20,
      baselineDelayMin: 5,
      currentDelayMin: 5,
      alertEmail: "ops-dispatch@fogline.in",
      lastAlertAt: null,
      lastAlertDelayMin: null,
      alertCount: 0,
      candidateFallbacks: [
        {
          trainNumber: "12273",
          trainName: "Howrah–NDLS Duronto Exp",
          fromCode: "HWH",
          toCode: "NDLS",
          scheduledDep: "2026-12-19T17:45:00+05:30",
          scheduledArr: "2026-12-20T11:25:00+05:30",
          platform: "PF-08",
          seatClassSummary: "2A / 3A Available",
        },
        {
          trainNumber: "12303",
          trainName: "Poorva Express",
          fromCode: "HWH",
          toCode: "NDLS",
          scheduledDep: "2026-12-19T19:35:00+05:30",
          scheduledArr: "2026-12-20T17:35:00+05:30",
          platform: "PF-11",
          seatClassSummary: "3A / SL RAC",
        },
        {
          trainNumber: "12311",
          trainName: "Netaji Express",
          fromCode: "HWH",
          toCode: "NDLS",
          scheduledDep: "2026-12-19T21:55:00+05:30",
          scheduledArr: "2026-12-20T20:55:00+05:30",
          platform: "PF-14",
          seatClassSummary: "2A / 3A / SL",
        },
      ],
    },
    {
      id: "trip-hwh-cnb-ndls",
      corridorLabel: "HWH → CNB → NDLS",
      corridorTag: "NORTH CENTRAL RLY · KANPUR INDO-GANGETIC FOG",
      fogCorridorLevel: "SEVERE",
      fogSeverityMultiplier: FOG_MULTIPLIER_BY_LEVEL.SEVERE,
      leg1: {
        trainNumber: "12313",
        trainName: "Sealdah Rajdhani",
        fromCode: "HWH",
        fromName: "Howrah Jn",
        toCode: "CNB",
        toName: "Kanpur Central",
        scheduledDep: "2026-12-18T16:50:00+05:30",
        scheduledArr: "2026-12-19T04:40:00+05:30",
        platform: "PF-02",
      },
      leg2: {
        trainNumber: "12003",
        trainName: "Lucknow Swarna Shatabdi",
        fromCode: "CNB",
        fromName: "Kanpur Central",
        toCode: "NDLS",
        toName: "New Delhi",
        scheduledDep: "2026-12-19T06:15:00+05:30",
        scheduledArr: "2026-12-19T12:25:00+05:30",
        platform: "PF-01",
      },
      stationTransferMin: 20,
      personalBufferMin: 15,
      baselineDelayMin: 45,
      currentDelayMin: 45,
      alertEmail: "ops-dispatch@fogline.in",
      lastAlertAt: null,
      lastAlertDelayMin: null,
      alertCount: 0,
      candidateFallbacks: [
        {
          trainNumber: "12419",
          trainName: "Gomti Express",
          fromCode: "CNB",
          toCode: "NDLS",
          scheduledDep: "2026-12-19T07:45:00+05:30",
          scheduledArr: "2026-12-19T15:00:00+05:30",
          platform: "PF-04",
          seatClassSummary: "CC / 2S Available",
        },
        {
          trainNumber: "12553",
          trainName: "Vaishali SF Express",
          fromCode: "CNB",
          toCode: "NDLS",
          scheduledDep: "2026-12-19T09:10:00+05:30",
          scheduledArr: "2026-12-19T16:15:00+05:30",
          platform: "PF-05",
          seatClassSummary: "3A / SL Available",
        },
        {
          trainNumber: "12561",
          trainName: "Swatantrata Senani Exp",
          fromCode: "CNB",
          toCode: "NDLS",
          scheduledDep: "2026-12-19T11:25:00+05:30",
          scheduledArr: "2026-12-19T18:45:00+05:30",
          platform: "PF-03",
          seatClassSummary: "2A / 3A Available",
        },
      ],
    },
    {
      id: "trip-lko-mb-dec",
      corridorLabel: "LKO → MB → DEC",
      corridorTag: "NORTHERN RLY · MORADABAD TERAI FOG (< 50M)",
      fogCorridorLevel: "SEVERE",
      fogSeverityMultiplier: FOG_MULTIPLIER_BY_LEVEL.SEVERE,
      leg1: {
        trainNumber: "12229",
        trainName: "Lucknow Mail",
        fromCode: "LKO",
        fromName: "Lucknow Charbagh",
        toCode: "MB",
        toName: "Moradabad Jn",
        scheduledDep: "2026-12-18T22:00:00+05:30",
        scheduledArr: "2026-12-19T03:25:00+05:30",
        platform: "PF-03",
      },
      leg2: {
        trainNumber: "15014",
        trainName: "Ranikhet Exp",
        fromCode: "MB",
        fromName: "Moradabad Jn",
        toCode: "DEC",
        toName: "Delhi Cantt",
        scheduledDep: "2026-12-19T04:20:00+05:30",
        scheduledArr: "2026-12-19T10:15:00+05:30",
        platform: "PF-02",
      },
      stationTransferMin: 18,
      personalBufferMin: 15,
      baselineDelayMin: 65,
      currentDelayMin: 65,
      alertEmail: "ops-dispatch@fogline.in",
      lastAlertAt: SEED_TIMESTAMP,
      lastAlertDelayMin: 65,
      alertCount: 1,
      candidateFallbacks: [
        {
          trainNumber: "15909",
          trainName: "Avadh Assam Express",
          fromCode: "MB",
          toCode: "DEC",
          scheduledDep: "2026-12-19T05:35:00+05:30",
          scheduledArr: "2026-12-19T11:20:00+05:30",
          platform: "PF-01",
          seatClassSummary: "2A / 3A / SL Available",
        },
        {
          trainNumber: "12391",
          trainName: "Shramjeevi SF Express",
          fromCode: "MB",
          toCode: "DEC",
          scheduledDep: "2026-12-19T07:15:00+05:30",
          scheduledArr: "2026-12-19T12:40:00+05:30",
          platform: "PF-04",
          seatClassSummary: "3A / SL Available",
        },
        {
          trainNumber: "14207",
          trainName: "Padmavat Express",
          fromCode: "MB",
          toCode: "DEC",
          scheduledDep: "2026-12-19T08:40:00+05:30",
          scheduledArr: "2026-12-19T14:10:00+05:30",
          platform: "PF-02",
          seatClassSummary: "2A / 3A Available",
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
        timestamp: SEED_TIMESTAMP,
        source: "EventBridge",
        action: "Scheduled 5m Fog Poll",
        detail: `Evaluated ${raw.leg1.trainNumber} -> ${raw.leg2.trainNumber} (+${raw.currentDelayMin}m delay)`,
        status: "OK",
      },
      {
        id: `evt-seed-ddb-${raw.id}`,
        timestamp: SEED_TIMESTAMP,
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
      updatedAt: SEED_TIMESTAMP,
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
        transport: "SIMULATION SNS",
        nowIso: SEED_TIMESTAMP,
      });
      alertLog.push(alertRecord);
      record.auditTrail.unshift({
        id: `evt-seed-sns-${raw.id}`,
        timestamp: SEED_TIMESTAMP,
        source: "SNS",
        action: "Published fogline-alerts",
        detail: `Dedup key ${decision.deduplicationKey} -> Fallback ${evaluation.selectedFallback?.trainNumber ?? "NONE"}`,
        status: "ALERT",
      });
    }

    return record;
  });

  return { trips, alertLog };
}
