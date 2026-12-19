import type { RiskStatus } from "./types";

export function formatIstTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "--:--";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

export function formatIstDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const day = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
  }).format(date);
  return `${day} ${formatIstTime(iso)}`;
}

export function formatAuditTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(date);
}

export function formatSignedMinutes(min: number): string {
  return min > 0 ? `+${min}m` : `${min}m`;
}

export function formatFogSeverityLabel(
  level: "LOW" | "MODERATE" | "SEVERE",
  stationCode: string
): string {
  switch (level) {
    case "SEVERE":
      return `Winter Fog Replay · ${stationCode}`;
    case "MODERATE":
      return `Fog Baseline · ${stationCode}`;
    default:
      return `Nominal · ${stationCode}`;
  }
}

export function formatLiveVisibilityCondition(visibilityMeters: number): string {
  const dist =
    visibilityMeters >= 1000
      ? `${(visibilityMeters / 1000).toFixed(1)} km`
      : `${Math.round(visibilityMeters)}m`;
  if (visibilityMeters <= 500) return `${dist} · Dense Fog`;
  if (visibilityMeters <= 2000) return `${dist} · Mist/Fog`;
  if (visibilityMeters <= 5000) return `${dist} · Haze`;
  return `${dist} · Clear`;
}

export function formatEscalationLabel(
  window:
    | "ALREADY_MISS_LIKELY"
    | "< 30m"
    | "30m – 60m"
    | "60m – 90m"
    | "> 90m (Stable)"
): string {
  switch (window) {
    case "ALREADY_MISS_LIKELY":
      return "Escalation: Already at risk";
    case "> 90m (Stable)":
      return "Escalation: Stable (>90m)";
    default:
      return `Escalation: ${window}`;
  }
}

export const STATUS_STYLES: Record<
  RiskStatus,
  {
    label: string;
    hex: string;
    tintHex: string;
    badgeBg: string;
    badgeText: string;
    badgeBorder: string;
    softSurface: string;
    railClass: string;
    barClass: string;
  }
> = {
  SAFE: {
    label: "Safe",
    hex: "#059669",
    tintHex: "#ECFDF5",
    badgeBg: "bg-[#ECFDF5]",
    badgeText: "text-[#059669]",
    badgeBorder: "border-[#A7F3D0]",
    softSurface: "border-[#A7F3D0] bg-[#ECFDF5]",
    railClass: "bg-[#059669]",
    barClass: "bg-[#059669]",
  },
  WATCH: {
    label: "Watch",
    hex: "#D97706",
    tintHex: "#FFFBEB",
    badgeBg: "bg-[#FFFBEB]",
    badgeText: "text-[#D97706]",
    badgeBorder: "border-[#FDE68A]",
    softSurface: "border-[#FDE68A] bg-[#FFFBEB]",
    railClass: "bg-[#D97706]",
    barClass: "bg-[#D97706]",
  },
  MISS_LIKELY: {
    label: "Miss likely",
    hex: "#DC2626",
    tintHex: "#FEF2F2",
    badgeBg: "bg-[#FEF2F2]",
    badgeText: "text-[#DC2626]",
    badgeBorder: "border-[#FECACA]",
    softSurface: "border-[#FECACA] bg-[#FEF2F2]",
    railClass: "bg-[#DC2626]",
    barClass: "bg-[#DC2626]",
  },
};

export const AWS_SOURCE_BADGE_STYLES: Record<string, string> = {
  EventBridge: "border-[#F59E0B]/40 bg-[#FFFBEB] text-[#B45309]",
  Lambda: "border-[#F59E0B]/40 bg-[#FFFBEB] text-[#B45309]",
  DynamoDB: "border-[#F59E0B]/40 bg-[#FFFBEB] text-[#B45309]",
  SNS: "border-[#F59E0B]/40 bg-[#FFFBEB] text-[#B45309]",
  NTES: "border-indigo-200 bg-indigo-50 text-indigo-700",
  RailYatri: "border-sky-200 bg-sky-50 text-sky-700",
  IMD_WEBHOOK: "border-amber-300 bg-amber-50 text-amber-800",
  Simulator: "border-slate-200 bg-slate-100 text-slate-700",
};
