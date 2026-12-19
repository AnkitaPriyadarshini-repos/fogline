import type { SelectedFallback } from "./types";

function formatIcsUtc(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "20261219T000000Z";
  }
  return date
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "Z");
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

export function buildFallbackIcs(params: {
  corridorLabel: string;
  leg1TrainNumber: string;
  currentDelayMin: number;
  stationTransferMin: number;
  fallback: SelectedFallback;
}): string {
  const {
    corridorLabel,
    leg1TrainNumber,
    currentDelayMin,
    stationTransferMin,
    fallback,
  } = params;

  const dtStart = formatIcsUtc(fallback.scheduledDep);
  const dtEnd = formatIcsUtc(fallback.scheduledArr);
  const dtStamp = formatIcsUtc(new Date().toISOString());
  const uid = `fogline-${fallback.trainNumber}-${dtStart}@example.invalid`;

  const summary = `Fogline Fallback: ${fallback.trainNumber} ${fallback.trainName} (${fallback.fromCode} -> ${fallback.toCode})`;
  const location = `${fallback.fromCode} (${fallback.platform})`;
  const description = [
    `Corridor: ${corridorLabel}`,
    `Trigger: Leg 1 (${leg1TrainNumber}) delayed +${currentDelayMin}m`,
    `Transfer Allowance: ${stationTransferMin}m | Safe Margin: +${fallback.connectionMarginMin}m`,
    `Seat Availability: ${fallback.seatClassSummary}`,
    ...(fallback.timetableLabel ? [`Schedule: ${fallback.timetableLabel}`] : []),
  ].join("\n");

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Fogline//Winter Rail Ops//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${uid}`,
    `DTSTAMP:${dtStamp}`,
    `DTSTART:${dtStart}`,
    `DTEND:${dtEnd}`,
    `SUMMARY:${escapeIcsText(summary)}`,
    `LOCATION:${escapeIcsText(location)}`,
    `DESCRIPTION:${escapeIcsText(description)}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ];

  return `${lines.join("\r\n")}\r\n`;
}

export function buildWhatsAppShareUrl(message: string): string {
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}
