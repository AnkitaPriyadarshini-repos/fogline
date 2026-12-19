import type { CreateTripInput } from "./types";

export interface ParsedPnrResult {
  parsed: CreateTripInput;
  summary: {
    pnr: string | null;
    detectedTrains: string[];
    suggestedTransferMin: number;
    parserNote: string;
  };
}

const STATION_NAMES: Record<string, string> = {
  BBS: "Bhubaneswar",
  HWH: "Howrah Jn",
  SDAH: "Sealdah",
  NDLS: "New Delhi",
  DLI: "Old Delhi",
  DEC: "Delhi Cantt",
  CNB: "Kanpur Central",
  LKO: "Lucknow Charbagh",
  MB: "Moradabad Jn",
  PNBE: "Patna Jn",
  PRYJ: "Prayagraj Jn",
  GZB: "Ghaziabad",
  AGC: "Agra Cantt",
};

const MAJOR_TRANSFER_MIN: Record<string, number> = {
  HWH: 25,
  NDLS: 25,
  CNB: 20,
  MB: 18,
  LKO: 20,
  PNBE: 20,
};

const DENSE_FOG_STATIONS = new Set(["CNB", "MB", "LKO", "NDLS", "DLI", "PNBE"]);

const MONTHS: Record<string, number> = {
  JAN: 0,
  FEB: 1,
  MAR: 2,
  APR: 3,
  MAY: 4,
  JUN: 5,
  JUL: 6,
  AUG: 7,
  SEP: 8,
  OCT: 9,
  NOV: 10,
  DEC: 11,
};

export const SAMPLE_IRCTC_PNR_SMS =
  "IRCTC PNR:2419857310 | Leg1: 12393 Sampoorna Kranti PNBE-CNB Dep 19-Dec 19:25 Arr 20-Dec 02:20 | Leg2: 12033 Kanpur Shatabdi CNB-NDLS Dep 20-Dec 06:00 Arr 20-Dec 11:20 | Alert: sandbox-passenger@example.invalid";

interface ExtractedLeg {
  trainNumber: string;
  trainName: string;
  fromCode: string;
  toCode: string;
  depIso: string;
  arrIso: string;
}

function buildIstIso(
  dayOpt: number | null,
  monthOpt: number | null,
  hour: number,
  minute: number,
  baseDate: { year: number; month: number; day: number }
): string {
  const day = dayOpt ?? baseDate.day;
  const month = monthOpt ?? baseDate.month;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${baseDate.year}-${pad(month + 1)}-${pad(day)}T${pad(hour)}:${pad(minute)}:00+05:30`;
}

function parseDateAndTime(
  segment: string,
  keyword: "Dep" | "Arr",
  fallbackDate: { year: number; month: number; day: number },
  defaultHour: number,
  defaultMin: number
): { iso: string; day: number; month: number } {
  // Match patterns like "Dep 19-Dec 19:25" or "Dep 19:25"
  const re = new RegExp(
    `${keyword}\\s*(?::|-)?\\s*(?:(\\d{1,2})[-\\s]([A-Za-z]{3})\\s+)?(\\d{1,2}):(\\d{2})`,
    "i"
  );
  const m = segment.match(re);
  if (!m) {
    return {
      iso: buildIstIso(
        fallbackDate.day,
        fallbackDate.month,
        defaultHour,
        defaultMin,
        fallbackDate
      ),
      day: fallbackDate.day,
      month: fallbackDate.month,
    };
  }
  const day = m[1] ? Number.parseInt(m[1], 10) : fallbackDate.day;
  const monKey = m[2] ? m[2].toUpperCase() : "";
  const month = monKey in MONTHS ? MONTHS[monKey] : fallbackDate.month;
  const hour = Number.parseInt(m[3], 10);
  const minute = Number.parseInt(m[4], 10);
  return {
    iso: buildIstIso(day, month, hour, minute, fallbackDate),
    day,
    month,
  };
}

function ensureChronological(earlierIso: string, laterIso: string): string {
  const t1 = Date.parse(earlierIso);
  const t2 = Date.parse(laterIso);
  if (!Number.isNaN(t1) && !Number.isNaN(t2) && t2 <= t1) {
    return new Date(t2 + 24 * 60 * 60_000).toISOString();
  }
  return laterIso;
}

function parseSegment(
  segment: string,
  index: number,
  baseDate: { year: number; month: number; day: number }
): ExtractedLeg | null {
  const trainMatch = segment.match(/\b(\d{5})\b/);
  if (!trainMatch) return null;
  const trainNumber = trainMatch[1];

  // Match route code pair like "PNBE-CNB" or "PNBE->CNB" or "PNBE to CNB"
  const routeMatch = segment.match(
    /\b([A-Z]{2,5})\s*(?:-|->|→|to)\s*([A-Z]{2,5})\b/i
  );
  const fromCode = routeMatch
    ? routeMatch[1].toUpperCase()
    : index === 0
      ? "PNBE"
      : "CNB";
  const toCode = routeMatch
    ? routeMatch[2].toUpperCase()
    : index === 0
      ? "CNB"
      : "NDLS";

  // Extract optional train name between trainNumber and route/Dep
  let trainName = `Express ${trainNumber}`;
  const afterTrain = segment.slice(
    (trainMatch.index ?? 0) + trainNumber.length
  );
  const nameMatch = afterTrain.match(
    /^\s*([A-Za-z][A-Za-z\s.&-]{2,28}?)(?=\s+[A-Z]{2,5}\s*(?:-|->|→|to)|\s+Dep\b|\s+DOJ\b|\s*\||$)/i
  );
  if (nameMatch && nameMatch[1].trim().length >= 3) {
    trainName = nameMatch[1].trim();
  }

  const dep = parseDateAndTime(segment, "Dep", baseDate, 19, 25);
  const arr = parseDateAndTime(
    segment,
    "Arr",
    { year: baseDate.year, month: dep.month, day: dep.day },
    2,
    20
  );

  // If no explicit Dep/Arr keywords, fall back to raw HH:mm timestamps
  let depIso = dep.iso;
  let arrIso = arr.iso;
  if (!/Dep\b/i.test(segment) && !/Arr\b/i.test(segment)) {
    const times = [...segment.matchAll(/\b(\d{1,2}):(\d{2})\b/g)];
    if (times[0]) {
      depIso = buildIstIso(
        baseDate.day,
        baseDate.month,
        Number(times[0][1]),
        Number(times[0][2]),
        baseDate
      );
    }
    if (times[1]) {
      arrIso = buildIstIso(
        baseDate.day,
        baseDate.month,
        Number(times[1][1]),
        Number(times[1][2]),
        baseDate
      );
    }
  }

  arrIso = ensureChronological(depIso, arrIso);

  return {
    trainNumber,
    trainName,
    fromCode,
    toCode,
    depIso,
    arrIso,
  };
}

/**
 * Heuristic parser for IRCTC-style PNR SMS or booking confirmation text.
 * Extracts two-leg train numbers, station codes, IST timestamps, and
 * recommends transfer/personal buffers.
 */
export function parsePnrSmsText(rawText: string): ParsedPnrResult {
  const text = rawText.trim();
  if (!text) {
    throw new Error("Please paste an IRCTC PNR SMS or booking snippet.");
  }

  const pnrMatch = text.match(/PNR[:\s#-]*([0-9]{10})/i);
  const pnr = pnrMatch ? pnrMatch[1] : null;

  const emailMatch = text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  const alertEmail = emailMatch ? emailMatch[0] : "(configured sandbox SNS recipient)";

  const baseDate = { year: 2026, month: 11, day: 19 }; // 19 Dec 2026

  // Split around pipe, newline, or "Leg2:" markers
  const rawSegments = text
    .split(/\n+|\||(?=\bLeg\s*2\b)/i)
    .map((s) => s.trim())
    .filter((s) => /\b\d{5}\b/.test(s));

  const extracted: ExtractedLeg[] = [];
  for (let i = 0; i < rawSegments.length && extracted.length < 2; i++) {
    const leg = parseSegment(rawSegments[i], extracted.length, baseDate);
    if (leg) extracted.push(leg);
  }

  // Handle single-line text with two 5-digit train numbers inline
  if (extracted.length === 1) {
    const allTrains = [...text.matchAll(/\b(\d{5})\b/g)];
    if (allTrains.length >= 2 && allTrains[1].index !== undefined) {
      const secondSlice = text.slice(allTrains[1].index);
      const leg2 = parseSegment(secondSlice, 1, baseDate);
      if (leg2) extracted.push(leg2);
    }
  }

  if (extracted.length === 0) {
    throw new Error(
      "Could not detect a 5-digit Indian Railways train number (e.g. 12393, 12033)."
    );
  }

  const leg1 = extracted[0];
  let leg2 = extracted[1];

  if (!leg2) {
    // Construct a sensible connecting Leg 2 if only 1 leg was pasted
    const leg1ArrMs = Date.parse(leg1.arrIso);
    const leg2DepIso = new Date(leg1ArrMs + 75 * 60_000).toISOString();
    const leg2ArrIso = new Date(leg1ArrMs + 395 * 60_000).toISOString();
    leg2 = {
      trainNumber: "12033",
      trainName: "Kanpur Shatabdi",
      fromCode: leg1.toCode,
      toCode: leg1.toCode === "NDLS" ? "DEC" : "NDLS",
      depIso: leg2DepIso,
      arrIso: leg2ArrIso,
    };
  } else {
    leg2.depIso = ensureChronological(leg1.arrIso, leg2.depIso);
    leg2.arrIso = ensureChronological(leg2.depIso, leg2.arrIso);
  }

  const transferCode = leg1.toCode;
  const suggestedTransferMin = MAJOR_TRANSFER_MIN[transferCode] ?? 20;
  const fogCorridorLevel = DENSE_FOG_STATIONS.has(transferCode)
    ? "SEVERE"
    : "MODERATE";

  const parsed: CreateTripInput = {
    leg1TrainNumber: leg1.trainNumber,
    leg1TrainName: leg1.trainName,
    fromCode: leg1.fromCode,
    fromName: STATION_NAMES[leg1.fromCode] ?? leg1.fromCode,
    transferCode,
    transferName: STATION_NAMES[transferCode] ?? transferCode,
    leg1ScheduledDep: leg1.depIso,
    leg1ScheduledArr: leg1.arrIso,
    leg1Platform: "PF-04",
    leg2TrainNumber: leg2.trainNumber,
    leg2TrainName: leg2.trainName,
    toCode: leg2.toCode,
    toName: STATION_NAMES[leg2.toCode] ?? leg2.toCode,
    leg2ScheduledDep: leg2.depIso,
    leg2ScheduledArr: leg2.arrIso,
    leg2Platform: "PF-01",
    stationTransferMin: suggestedTransferMin,
    personalBufferMin: 15,
    initialDelayMin: 15,
    fogCorridorLevel,
    alertEmail,
  };

  return {
    parsed,
    summary: {
      pnr,
      detectedTrains: [leg1.trainNumber, leg2.trainNumber],
      suggestedTransferMin,
      parserNote:
        extracted.length >= 2
          ? `Parsed 2 legs (${leg1.trainNumber} → ${leg2.trainNumber}) via ${transferCode}; suggested ${suggestedTransferMin}m junction transfer.`
          : `Parsed Leg 1 (${leg1.trainNumber}) and auto-paired connecting Leg 2 (${leg2.trainNumber}) from ${transferCode}.`,
    },
  };
}
