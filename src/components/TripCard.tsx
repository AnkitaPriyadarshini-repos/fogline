"use client";

import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  ArrowRight,
  Calculator,
  Check,
  CheckCircle2,
  Clock,
  CloudFog,
  Eye,
  RotateCcw,
  Share2,
  ShieldAlert,
  TrainFront,
  Zap,
} from "lucide-react";
import { useEffect, useState } from "react";
import { forecastCorridorFog } from "@/lib/fog-forecast";
import { formatEscalationLabel, formatIstDateTime, formatIstTime, formatLiveVisibilityCondition, formatSignedMinutes, STATUS_STYLES } from "@/lib/format";
import { buildTripCardViewModel } from "@/lib/trip-view-model";
import type { TripRecord } from "@/lib/types";
import { FallbackPanel } from "./FallbackPanel";

export type ViewMode = "PASSENGER" | "OPS";

interface TripCardProps {
  trip: TripRecord;
  viewMode: ViewMode;
  isSimulating: boolean;
  isHighlighted?: boolean;
  onSimulate: (
    tripId: string,
    options: { deltaMin?: number; reset?: boolean }
  ) => void;
  onInspect: (trip: TripRecord) => void;
  onShare: (message: string) => void;
}

function StatusIcon({ status }: { status: TripRecord["evaluation"]["status"] }) {
  if (status === "SAFE") return <CheckCircle2 className="h-3.5 w-3.5" />;
  if (status === "WATCH") return <AlertTriangle className="h-3.5 w-3.5" />;
  return <ShieldAlert className="h-3.5 w-3.5" />;
}

function formatEvaluatedAgo(iso: string | undefined): {
  label: string;
  isStale: boolean;
} {
  const ts = iso ? Date.parse(iso) : Number.NaN;
  if (Number.isNaN(ts)) {
    return { label: "Evaluated recently", isStale: false };
  }
  const diffMin = Math.max(0, Math.floor((Date.now() - ts) / 60_000));
  if (diffMin < 1) {
    return { label: "Evaluated <1m ago", isStale: false };
  }
  return {
    label: `Evaluated ${diffMin}m ago`,
    isStale: diffMin > 15,
  };
}

function buildHumanVerdict(trip: TripRecord): string {
  const { evaluation, leg1, stationTransferMin } = trip;
  if (evaluation.status === "MISS_LIKELY") {
    if (evaluation.selectedFallback) {
      return `Likely missed connection · Switch to ${evaluation.selectedFallback.trainNumber} (+${evaluation.selectedFallback.connectionMarginMin}m net margin)`;
    }
    return `Likely missed connection · No same-day fallback meets ≥ ${stationTransferMin + 15}m`;
  }
  if (evaluation.status === "WATCH") {
    return `Tight connection (${formatSignedMinutes(evaluation.netMarginMin)} margin) · Monitor fog at ${leg1.toCode}`;
  }
  return `Comfortable connection (${formatSignedMinutes(evaluation.netMarginMin)} margin) · On track via ${leg1.toCode}`;
}

function buildShareSummary(trip: TripRecord): string {
  const { evaluation, leg1 } = trip;
  if (evaluation.status === "MISS_LIKELY" && evaluation.selectedFallback) {
    return `Fogline Alert: ${leg1.trainNumber} ${leg1.trainName} +${trip.currentDelayMin}m at ${leg1.toCode} — switch to ${evaluation.selectedFallback.trainNumber} ${evaluation.selectedFallback.trainName} (+${evaluation.selectedFallback.connectionMarginMin}m margin)`;
  }
  return `Fogline Status (${evaluation.status}): ${trip.corridorLabel} · ${leg1.trainNumber} +${trip.currentDelayMin}m at ${leg1.toCode} (net margin ${formatSignedMinutes(evaluation.netMarginMin)})`;
}

export function TripCard({
  trip,
  viewMode,
  isSimulating,
  isHighlighted = false,
  onSimulate,
  onInspect,
  onShare,
}: TripCardProps) {
  const [copied, setCopied] = useState(false);
  const [nowMs, setNowMs] = useState<number>(
    () => Date.parse(trip.lastEvaluatedAt ?? trip.updatedAt) || 0
  );

  useEffect(() => {
    setNowMs(Date.now());
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, [trip.lastEvaluatedAt, trip.updatedAt]);

  const { evaluation } = trip;
  const style = STATUS_STYLES[evaluation.status];
  const isDelayed = trip.currentDelayMin > 0;
  const isOps = viewMode === "OPS";

  const forecast = forecastCorridorFog({
    transferCode: trip.leg1.toCode,
    fogCorridorLevel: trip.fogCorridorLevel,
    fogSeverityMultiplier: trip.fogSeverityMultiplier,
    currentDelayMin: trip.currentDelayMin,
    netMarginMin: evaluation.netMarginMin,
    visibilityMeters:
      trip.visibilityMeters ?? trip.liveWeather?.visibilityMeters,
  });
  const isOpenMeteoLive =
    trip.visibilityMeters === undefined &&
    trip.liveWeather?.source === "OPEN_METEO";
  const isScenarioActive =
    trip.currentDelayMin !== trip.baselineDelayMin ||
    trip.visibilityMeters !== undefined;
  const freshness = formatEvaluatedAgo(trip.lastEvaluatedAt ?? trip.updatedAt);
  const liveVisText = trip.liveWeather
    ? formatLiveVisibilityCondition(trip.liveWeather.visibilityMeters)
    : formatLiveVisibilityCondition(forecast.visibilityMeters);
  const viewModel = buildTripCardViewModel(trip, nowMs || undefined);

  const humanVerdict = buildHumanVerdict(trip);
  const marginTooltip = `Transfer buffer (${evaluation.scheduledGapMin}m gap − ${trip.stationTransferMin}m transfer − ${trip.personalBufferMin}m personal) minus projected fog delay (${trip.currentDelayMin}m) = ${formatSignedMinutes(evaluation.netMarginMin)} net margin`;

  const requiredBufferMin = trip.stationTransferMin + trip.personalBufferMin;
  const totalWindowMin = Math.max(
    1,
    evaluation.scheduledGapMin,
    requiredBufferMin + 20
  );
  const delayConsumedPct = Math.min(
    100,
    Math.round((trip.currentDelayMin / totalWindowMin) * 100)
  );
  const transferPct = Math.min(
    100 - delayConsumedPct,
    Math.round((trip.stationTransferMin / totalWindowMin) * 100)
  );
  const remainingMarginPct = Math.max(
    0,
    Math.min(
      100 - delayConsumedPct - transferPct,
      Math.round(
        (Math.max(0, evaluation.effectiveBufferMin) / totalWindowMin) * 100
      )
    )
  );

  async function handleCopyShare() {
    const summary = buildShareSummary(trip);
    try {
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(summary);
      }
    } catch {
      // Clipboard write may be restricted in non-focused contexts; still surface toast
    }
    setCopied(true);
    onShare(summary);
    window.setTimeout(() => setCopied(false), 1800);
  }

  return (
    <motion.article
      id={`trip-${trip.id}`}
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: "easeOut" }}
      className={`group relative overflow-hidden rounded-2xl border bg-[#FFFFFF] shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md ${
        isHighlighted
          ? "border-[#4F46E5] ring-2 ring-[#4F46E5]/30"
          : "border-[#E2E8F0] hover:border-slate-300"
      }`}
    >
      {/* Left 4px Semantic Status Accent Rail */}
      <div
        className={`absolute bottom-0 left-0 top-0 w-1 transition-colors duration-300 ${style.railClass}`}
        aria-hidden="true"
      />

      <div className="p-4 pl-5 sm:p-5 sm:pl-6">
        {/* Card Header Row: Human Verdict + Unified Margin + Status + Share */}
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-mono text-base font-bold tracking-tight text-[#0F172A] sm:text-lg">
                {trip.corridorLabel}
              </h2>

              <span
                title="First ticket ends at the junction; Leg 2 is booked separately, so missed transfers require rebooking or cancellation."
                className="inline-flex items-center rounded-full border border-slate-300 bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-700"
              >
                Journey type: separate tickets
              </span>

              {/* Distinct Badge 1: Real Live Open-Meteo Weather */}
              <span
                title={
                  trip.liveWeather?.source === "OPEN_METEO"
                    ? `Live Open-Meteo conditions at ${trip.liveWeather.stationName}: ${trip.liveWeather.weatherSummary} (${trip.liveWeather.relativeHumidityPct}% RH)`
                    : "Deterministic fallback visibility (Open-Meteo unavailable)"
                }
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-medium tabular-nums ${
                  trip.liveWeather?.source === "OPEN_METEO"
                    ? trip.liveWeather.visibilityMeters <= 1000
                      ? "border-amber-300 bg-amber-50 text-amber-800"
                      : "border-emerald-200 bg-emerald-50 text-emerald-800"
                    : "border-slate-200 bg-slate-100 text-slate-700"
                }`}
              >
                <Eye className="h-3 w-3" />
                {viewModel.liveNowLabel}
              </span>

              {/* Distinct Badge 2: Scenario Fog Event Time (Explicitly Not Now) */}
              <span
                title="Replayable winter fog delay scenario evaluated over live AWS infrastructure"
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-medium tabular-nums ${
                  isScenarioActive
                    ? "border-indigo-300 bg-indigo-50 text-indigo-800"
                    : "border-slate-200 bg-slate-50 text-slate-700"
                }`}
              >
                <CloudFog className="h-3 w-3" />
                {viewModel.scenarioTimeLabel}
              </span>

              {/* Timetable Provenance & Approximate Basis Label */}
              <a
                href="https://github.com/AnkitaPriyadarshini-repos/fogline/blob/main/docs/TIMETABLES.md"
                target="_blank"
                rel="noopener noreferrer"
                title="View timetable provenance & verification table (docs/TIMETABLES.md). Times are approximate; confirm on NTES or IRCTC."
                className="inline-flex items-center rounded-full border border-slate-300 bg-white px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-700 underline-offset-2 hover:border-slate-400 hover:underline"
              >
                {viewModel.timetableBasisLabel}
              </a>

              {trip.timetableLabel && (
                <span
                  className={`inline-flex items-center rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                    trip.timetableType === "ILLUSTRATIVE"
                      ? "border-amber-200 bg-amber-50/70 text-amber-800"
                      : "border-slate-200 bg-white text-slate-700"
                  }`}
                >
                  {trip.timetableLabel}
                </span>
              )}

              {/* Per-Corridor Leg Phase Chip (En route / Arrived) */}
              {viewModel.legPhaseLabel && (
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                    viewModel.isLeg1Arrived
                      ? "border-amber-300 bg-amber-50 text-amber-800"
                      : "border-sky-200 bg-sky-50 text-sky-800"
                  }`}
                >
                  {viewModel.legPhaseLabel}
                </span>
              )}

              {/* Per-Corridor Freshness Badge */}
              <span
                title={`Last evaluated at ${trip.lastEvaluatedAt ?? trip.updatedAt}`}
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${
                  freshness.isStale
                    ? "border-amber-300 bg-amber-50 text-amber-800"
                    : "border-slate-200 bg-slate-50 text-slate-600"
                }`}
              >
                <Clock className="h-2.5 w-2.5" />
                {freshness.label}
              </span>

              {isOps && (
                <span className="rounded-full border border-[#F59E0B]/30 bg-[#FFFBEB] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#B45309]">
                  {trip.fogSeverityMultiplier.toFixed(2)}× VOLATILITY
                </span>
              )}
            </div>

            {/* Crisp Human-First Verdict */}
            <p className="mt-1 text-xs font-medium text-slate-700">
              {humanVerdict}
            </p>

            {isOps && (
              <p className="mt-1 font-mono text-[11px] tabular-nums text-slate-600">
                {trip.corridorTag} · ALERTS SENT:{" "}
                <span className="font-semibold text-[#0F172A]">
                  {trip.alertCount}
                </span>
              </p>
            )}
          </div>

          {/* Right: Unified Margin Badge + Risk (Ops only) + Status + Share */}
          <div className="flex flex-wrap items-center gap-2">
            <div
              title={marginTooltip}
              className="cursor-help rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 font-mono text-xs"
            >
              <span className="text-slate-600">NET MARGIN </span>
              <span
                className="font-bold tabular-nums"
                style={{ color: style.hex }}
              >
                {formatSignedMinutes(evaluation.netMarginMin)}
              </span>
            </div>

            {isOps && (
              <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 font-mono text-xs">
                <span className="text-slate-600">RISK </span>
                <span className="font-bold tabular-nums text-[#0F172A]">
                  {evaluation.riskScore.toFixed(2)}
                </span>
              </div>
            )}

            <motion.span
              key={evaluation.status}
              initial={{ scale: 0.94, opacity: 0.7 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ duration: 0.18 }}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-xs font-bold ${style.badgeBg} ${style.badgeText} ${style.badgeBorder}`}
            >
              <StatusIcon status={evaluation.status} />
              {style.label}
            </motion.span>

            <button
              type="button"
              onClick={handleCopyShare}
              title="Copy shareable status summary"
              aria-label={`Copy shareable status for ${trip.corridorLabel}`}
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 font-mono text-[11px] font-medium transition-colors ${
                copied
                  ? "border-emerald-300 bg-emerald-50 text-emerald-700"
                  : "border-[#E2E8F0] bg-white text-slate-600 hover:border-slate-400 hover:text-[#0F172A]"
              }`}
            >
              {copied ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <Share2 className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        </div>

        {/* Interactive Horizontal Journey Progress & Transfer Bar */}
        <div className="mt-3.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC]/80 p-3.5">
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-12 lg:items-center">
            {/* Leg 1 Segment */}
            <div className="rounded-lg border border-[#E2E8F0] bg-white p-3 lg:col-span-5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="flex h-6 w-6 items-center justify-center rounded-md bg-[#0B1220] text-white">
                    <TrainFront className="h-3.5 w-3.5" />
                  </span>
                  <div>
                    <span className="font-mono text-xs font-bold text-[#0F172A]">
                      {trip.leg1.trainNumber}
                    </span>{" "}
                    <span className="text-xs font-semibold text-[#0F172A]">
                      {trip.leg1.trainName}
                    </span>
                  </div>
                </div>
                <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600">
                  {trip.leg1.platform}
                </span>
              </div>

              <div className="mt-2.5 grid grid-cols-2 gap-3 font-mono">
                <div>
                  <div className="text-[10px] font-medium uppercase text-slate-600">
                    DEP {trip.leg1.fromCode}
                  </div>
                  <div className="text-sm font-bold tabular-nums text-[#0F172A]">
                    {formatIstTime(trip.leg1.scheduledDep)}
                  </div>
                  <div className="text-[10px] text-slate-600">
                    {formatIstDateTime(trip.leg1.scheduledDep)}
                  </div>
                </div>
                <div>
                  <div className="flex items-center gap-1.5 text-[10px] font-medium uppercase text-slate-600">
                    <span>ARR {trip.leg1.toCode}</span>
                    {isDelayed && (
                      <span
                        className={`rounded px-1 font-bold tabular-nums ${
                          evaluation.status === "MISS_LIKELY"
                            ? "bg-[#FEF2F2] text-[#DC2626]"
                            : "bg-[#FFFBEB] text-[#D97706]"
                        }`}
                      >
                        +{trip.currentDelayMin}m
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-baseline gap-0.5">
                    {isDelayed ? (
                      <>
                        <span className="mr-1.5 text-xs text-slate-400 line-through decoration-rose-500/70 tabular-nums">
                          {formatIstTime(trip.leg1.scheduledArr)}
                        </span>
                        <span className="text-sm font-bold tabular-nums text-[#0F172A]">
                          {formatIstTime(evaluation.projectedLeg1Arr)}
                        </span>
                      </>
                    ) : (
                      <span className="text-sm font-bold tabular-nums text-[#0F172A]">
                        {formatIstTime(trip.leg1.scheduledArr)}
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] text-slate-600">
                    {isDelayed ? "PROJECTED IST" : "ON SCHEDULE"}
                  </div>
                </div>
              </div>
            </div>

            {/* Junction Transfer Node with Pulsing Fog Halo */}
            <div className="flex flex-col items-center justify-center lg:col-span-2">
              <div className="relative flex items-center justify-center">
                {isDelayed && (
                  <>
                    <span
                      className={`absolute -inset-2 animate-ping rounded-full opacity-25 ${
                        evaluation.status === "MISS_LIKELY"
                          ? "bg-[#DC2626]"
                          : "bg-[#D97706]"
                      }`}
                      aria-hidden="true"
                    />
                    <span
                      className={`absolute -inset-1.5 rounded-full opacity-30 blur-[2px] ${
                        evaluation.status === "MISS_LIKELY"
                          ? "bg-[#DC2626]"
                          : "bg-[#D97706]"
                      }`}
                      aria-hidden="true"
                    />
                  </>
                )}
                <div
                  title={marginTooltip}
                  className={`relative flex cursor-help items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-xs font-bold shadow-sm ${style.softSurface}`}
                  style={{ color: style.hex }}
                >
                  {isDelayed && <CloudFog className="h-3.5 w-3.5" />}
                  <span>{trip.leg1.toCode}</span>
                </div>
              </div>

              <div
                title={marginTooltip}
                className="mt-1.5 cursor-help text-center font-mono text-[10px] tabular-nums text-slate-600"
              >
                <div>
                  XFER {trip.stationTransferMin}m · PERS {trip.personalBufferMin}m
                </div>
              </div>
            </div>

            {/* Leg 2 Segment */}
            <div className="rounded-lg border border-[#E2E8F0] bg-white p-3 lg:col-span-5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="flex h-6 w-6 items-center justify-center rounded-md border border-[#E2E8F0] bg-[#F8FAFC] text-[#0F172A]">
                    <ArrowRight className="h-3.5 w-3.5" />
                  </span>
                  <div>
                    <span className="font-mono text-xs font-bold text-[#0F172A]">
                      {trip.leg2.trainNumber}
                    </span>{" "}
                    <span className="text-xs font-semibold text-[#0F172A]">
                      {trip.leg2.trainName}
                    </span>
                  </div>
                </div>
                <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600">
                  {trip.leg2.platform}
                </span>
              </div>

              <div className="mt-2.5 grid grid-cols-2 gap-3 font-mono">
                <div>
                  <div className="text-[10px] font-medium uppercase text-slate-600">
                    DEP {trip.leg2.fromCode}
                  </div>
                  <div className="text-sm font-bold tabular-nums text-[#0F172A]">
                    {formatIstTime(trip.leg2.scheduledDep)}
                  </div>
                  <div className="text-[10px] text-slate-600">
                    {formatIstDateTime(trip.leg2.scheduledDep)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-medium uppercase text-slate-600">
                    ARR {trip.leg2.toCode}
                  </div>
                  <div className="text-sm font-bold tabular-nums text-[#0F172A]">
                    {formatIstTime(trip.leg2.scheduledArr)}
                  </div>
                  <div className="text-[10px] text-slate-600">
                    {formatIstDateTime(trip.leg2.scheduledArr)}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Shaded Buffer Gap Bar */}
          <div className="mt-2.5 border-t border-slate-200/80 pt-2">
            <div className="mb-1 flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] font-medium tabular-nums text-slate-600">
              <span>
                TRANSFER WINDOW ({evaluation.scheduledGapMin}m SCHEDULED GAP)
              </span>
              <span style={{ color: style.hex }} className="font-bold tabular-nums">
                {evaluation.status === "MISS_LIKELY"
                  ? `DEFICIT ${Math.abs(evaluation.netMarginMin)}m BELOW SAFE THRESHOLD`
                  : evaluation.status === "WATCH"
                    ? `TIGHT BUFFER: +${evaluation.netMarginMin}m MARGIN`
                    : `HEALTHY BUFFER: +${evaluation.netMarginMin}m MARGIN`}
              </span>
            </div>
            <div className="flex h-2 w-full overflow-hidden rounded-full border border-[#E2E8F0] bg-slate-100">
              {delayConsumedPct > 0 && (
                <div
                  className="h-full bg-[#DC2626]/80 transition-all duration-300"
                  style={{ width: `${delayConsumedPct}%` }}
                  title={`Fog delay consumed: ${trip.currentDelayMin}m`}
                />
              )}
              {transferPct > 0 && (
                <div
                  className="h-full bg-slate-400/70 transition-all duration-300"
                  style={{ width: `${transferPct}%` }}
                  title={`Station transfer allowance: ${trip.stationTransferMin}m`}
                />
              )}
              {remainingMarginPct > 0 && (
                <div
                  className="h-full transition-all duration-300"
                  style={{
                    width: `${remainingMarginPct}%`,
                    backgroundColor: style.hex,
                  }}
                  title={`Net margin: ${formatSignedMinutes(evaluation.netMarginMin)}`}
                />
              )}
            </div>

            {/* +30m / +60m / +90m Fog Forecast Strip */}
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[10px] tabular-nums">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  title={
                    isOpenMeteoLive && trip.liveWeather
                      ? `Live Open-Meteo reading at ${trip.liveWeather.stationName}: ${trip.liveWeather.weatherSummary} (${trip.liveWeather.relativeHumidityPct}% RH, ${trip.liveWeather.observedAt})`
                      : "Simulated IMD / webhook visibility telemetry"
                  }
                  className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-bold tabular-nums ${
                    isOpenMeteoLive
                      ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                      : "bg-slate-100 text-slate-700"
                  }`}
                >
                  <Eye className="h-3 w-3 text-[#4F46E5]" />
                  {isOpenMeteoLive && trip.liveWeather
                    ? `Live now · Open-Meteo ${trip.liveWeather.stationCode} (${liveVisText} · ${trip.liveWeather.relativeHumidityPct}% RH)`
                    : trip.visibilityMeters !== undefined
                      ? `Scenario visibility override (${forecast.visibilityMeters}m, not now)`
                      : `Live now · fallback visibility (${forecast.visibilityMeters}m)`}
                </span>
                <span className="font-semibold text-slate-600">
                  Fog heuristic projection:
                </span>
                <span className="text-[#0F172A]">
                  +30m → <strong>+{forecast.projectedDelayAt30m}m</strong>
                </span>
                <span className="text-slate-400">·</span>
                <span className="text-[#0F172A]">
                  +60m → <strong>+{forecast.projectedDelayAt60m}m</strong>
                </span>
                <span className="text-slate-400">·</span>
                <span className="text-[#0F172A]">
                  +90m → <strong>+{forecast.projectedDelayAt90m}m</strong>
                </span>
              </div>

              <span
                className={`rounded px-1.5 py-0.5 font-bold ${
                  forecast.riskEscalationWindow === "ALREADY_MISS_LIKELY" ||
                  forecast.riskEscalationWindow === "< 30m"
                    ? "bg-red-50 text-[#DC2626]"
                    : forecast.riskEscalationWindow === "30m – 60m" ||
                        forecast.riskEscalationWindow === "60m – 90m"
                      ? "bg-amber-50 text-[#D97706]"
                      : "bg-emerald-50 text-[#059669]"
                }`}
              >
                {formatEscalationLabel(forecast.riskEscalationWindow)}
              </span>
            </div>
          </div>
        </div>

        {/* Simulation Controls & Audit Trigger */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 inline-flex items-center gap-1 font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-600">
              <Zap className="h-3 w-3 text-[#F59E0B]" />
              Simulate Fog Delay:
            </span>
            {[15, 45, 90].map((delta) => (
              <button
                key={delta}
                type="button"
                disabled={isSimulating}
                onClick={() => onSimulate(trip.id, { deltaMin: delta })}
                className={`rounded-lg border px-2.5 py-1 font-mono text-xs font-semibold shadow-sm transition-all hover:-translate-y-px hover:shadow active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]/30 disabled:opacity-50 ${
                  delta === 90
                    ? "border-red-300 bg-[#FEF2F2] text-[#DC2626] hover:border-[#DC2626] hover:bg-red-100"
                    : delta === 45
                      ? "border-amber-300 bg-[#FFFBEB] text-[#D97706] hover:border-[#D97706] hover:bg-amber-100"
                      : "border-slate-300 bg-white text-[#0F172A] hover:border-slate-500 hover:bg-slate-100"
                }`}
              >
                +{delta}m{delta === 90 ? " Fog Delay" : ""}
              </button>
            ))}
            <button
              type="button"
              disabled={
                isSimulating || trip.currentDelayMin === trip.baselineDelayMin
              }
              onClick={() => onSimulate(trip.id, { reset: true })}
              className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1 font-mono text-xs font-medium text-slate-600 transition-all hover:border-slate-400 hover:text-[#0F172A] active:scale-[0.96] disabled:opacity-40"
            >
              <RotateCcw className="h-3 w-3" />
              Reset
            </button>
          </div>

          <button
            type="button"
            onClick={() => onInspect(trip)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-1 font-mono text-xs font-semibold text-[#0F172A] shadow-sm transition-all hover:border-[#4F46E5] hover:text-[#4F46E5] active:scale-[0.98]"
          >
            <Calculator className="h-3.5 w-3.5" />
            {isOps ? "Formula & Event Audit" : "Timeline & Details"}
          </button>
        </div>

        {/* Automatic Electric-Indigo Fallback Panel when MISS_LIKELY */}
        <AnimatePresence initial={false}>
          {evaluation.status === "MISS_LIKELY" && (
            <motion.div
              key="fallback-panel"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.22 }}
              className="overflow-hidden"
            >
              <FallbackPanel
                fallback={evaluation.selectedFallback}
                transferCode={trip.leg1.toCode}
                stationTransferMin={trip.stationTransferMin}
                personalBufferMin={trip.personalBufferMin}
                corridorLabel={trip.corridorLabel}
                leg1TrainNumber={trip.leg1.trainNumber}
                leg1TrainName={trip.leg1.trainName}
                currentDelayMin={trip.currentDelayMin}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.article>
  );
}
