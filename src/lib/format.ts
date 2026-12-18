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

export const STATUS_STYLES: Record<
  RiskStatus,
  {
    label: string;
    hex: string;
    badgeBg: string;
    badgeText: string;
    badgeBorder: string;
    railClass: string;
  }
> = {
  SAFE: {
    label: "SAFE",
    hex: "#0F7A4A",
    badgeBg: "bg-[#0F7A4A]/10",
    badgeText: "text-[#0F7A4A]",
    badgeBorder: "border-[#0F7A4A]/30",
    railClass: "bg-[#0F7A4A]",
  },
  WATCH: {
    label: "WATCH",
    hex: "#C27803",
    badgeBg: "bg-[#C27803]/10",
    badgeText: "text-[#C27803]",
    badgeBorder: "border-[#C27803]/30",
    railClass: "bg-[#C27803]",
  },
  MISS_LIKELY: {
    label: "MISS_LIKELY",
    hex: "#C81E1E",
    badgeBg: "bg-[#C81E1E]/10",
    badgeText: "text-[#C81E1E]",
    badgeBorder: "border-[#C81E1E]/30",
    railClass: "bg-[#C81E1E]",
  },
};
