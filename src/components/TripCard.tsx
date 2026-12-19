"use client";

import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  ArrowRight,
  Calculator,
  CheckCircle2,
  CloudFog,
  Eye,
  RotateCcw,
  ShieldAlert,
  TrainFront,
  Zap,
} from "lucide-react";
import { forecastCorridorFog } from "@/lib/fog-forecast";
import {
  formatFogSeverityLabel,
  formatIstDateTime,
  formatIstTime,
  formatSignedMinutes,
  STATUS_STYLES,
} from "@/lib/format";
import type { TripRecord } from "@/lib/types";
import { FallbackPanel } from "./FallbackPanel";

interface TripCardProps {
  trip: TripRecord;
  isSimulating: boolean;
  isHighlighted?: boolean;
  onSimulate: (
    tripId: string,
    options: { deltaMin?: number; reset?: boolean }
  ) => void;
  onInspect: (trip: TripRecord) => void;
}

function StatusIcon({ status }: { status: TripRecord["evaluation"]["status"] }) {
  if (status === "SAFE") return <CheckCircle2 className="h-3.5 w-3.5" />;
  if (status === "WATCH") return <AlertTriangle className="h-3.5 w-3.5" />;
  return <ShieldAlert className="h-3.5 w-3.5" />;
}

export function TripCard({
  trip,
  isSimulating,
  isHighlighted = false,
  onSimulate,
  onInspect,
}: TripCardProps) {
  const { evaluation } = trip;
  const style = STATUS_STYLES[evaluation.status];
  const isDelayed = trip.currentDelayMin > 0;
  const forecast = forecastCorridorFog({
    transferCode: trip.leg1.toCode,
    fogCorridorLevel: trip.fogCorridorLevel,
    fogSeverityMultiplier: trip.fogSeverityMultiplier,
    currentDelayMin: trip.currentDelayMin,
    netMarginMin: evaluation.netMarginMin,
    visibilityMeters: trip.visibilityMeters,
  });

  // Buffer gap bar proportions for the visual timeline strip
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
      Math.round((Math.max(0, evaluation.effectiveBufferMin) / totalWindowMin) * 100)
    )
  );

  return (
    <motion.article
      id={`trip-${trip.id}`}
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: "easeOut" }}
      className={`group relative overflow-hidden rounded-xl border bg-[#FFFFFF] shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md ${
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

      <div className="p-3.5 pl-5 sm:p-4 sm:pl-5">
        {/* Card Header Row */}
        <div className="flex flex-wrap items-start justify-between gap-2.5 border-b border-slate-100 pb-2.5">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-mono text-base font-bold tracking-tight text-[#0F172A] sm:text-lg">
                {trip.corridorLabel}
              </h2>

              {/* Corridor Fog Severity Pill */}
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-medium ${
                  trip.fogCorridorLevel === "SEVERE"
                    ? "border-amber-300/80 bg-amber-50 text-amber-800"
                    : trip.fogCorridorLevel === "MODERATE"
                      ? "border-slate-200 bg-slate-100 text-slate-700"
                      : "border-emerald-200 bg-emerald-50 text-emerald-700"
                }`}
              >
                <CloudFog className="h-3 w-3" />
                {formatFogSeverityLabel(trip.fogCorridorLevel, trip.leg1.toCode)}
              </span>

              <span className="rounded-full border border-[#F59E0B]/30 bg-[#FFFBEB] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#B45309]">
                {trip.fogSeverityMultiplier.toFixed(2)}× VOLATILITY
              </span>
            </div>
            <p className="mt-0.5 font-mono text-[11px] text-slate-600">
              {trip.corridorTag} · {trip.alertEmail} · ALERTS SENT:{" "}
              <span className="font-semibold text-[#0F172A]">
                {trip.alertCount}
              </span>
            </p>
          </div>

          {/* Right Metrics & Semantic Status Badge */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 font-mono text-xs">
              <span className="text-slate-600">EFF. BUFFER </span>
              <span
                className="font-bold tabular-nums"
                style={{ color: style.hex }}
              >
                {formatSignedMinutes(evaluation.effectiveBufferMin)}
              </span>
            </div>

            <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 font-mono text-xs">
              <span className="text-slate-600">RISK </span>
              <span className="font-bold tabular-nums text-[#0F172A]">
                {evaluation.riskScore.toFixed(2)}
              </span>
            </div>

            <motion.span
              key={evaluation.status}
              initial={{ scale: 0.94, opacity: 0.7 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ duration: 0.18 }}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-xs font-bold tracking-wide ${style.badgeBg} ${style.badgeText} ${style.badgeBorder}`}
            >
              <StatusIcon status={evaluation.status} />
              {style.label}
            </motion.span>
          </div>
        </div>

        {/* Interactive Horizontal Journey Progress & Transfer Bar */}
        <div className="mt-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC]/90 p-3">
          {/* Top Timeline Track: Leg 1 -> Junction Transfer Node -> Leg 2 */}
          <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-12 lg:items-center">
            {/* Leg 1 Segment */}
            <div className="rounded-lg border border-[#E2E8F0] bg-white p-2.5 lg:col-span-5">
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

              <div className="mt-2 grid grid-cols-2 gap-3 font-mono">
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
                        className={`rounded px-1 font-bold ${
                          evaluation.status === "MISS_LIKELY"
                            ? "bg-[#FEF2F2] text-[#DC2626]"
                            : "bg-[#FFFBEB] text-[#D97706]"
                        }`}
                      >
                        +{trip.currentDelayMin}m
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-baseline gap-2">
                    {isDelayed ? (
                      <>
                        <span className="text-xs text-[#DC2626] line-through tabular-nums">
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

            {/* Junction Transfer Node with Pulsing Fog Halo when Delayed */}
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
                  className={`relative flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-xs font-bold shadow-sm ${style.softSurface}`}
                  style={{ color: style.hex }}
                >
                  {isDelayed && <CloudFog className="h-3.5 w-3.5" />}
                  <span>{trip.leg1.toCode}</span>
                </div>
              </div>

              <div className="mt-1.5 text-center font-mono text-[10px] text-slate-600">
                <div>XFER {trip.stationTransferMin}m · PERS {trip.personalBufferMin}m</div>
                <div
                  className="mt-0.5 font-bold"
                  style={{ color: style.hex }}
                >
                  NET MARGIN {formatSignedMinutes(evaluation.netMarginMin)}
                </div>
              </div>
            </div>

            {/* Leg 2 Segment */}
            <div className="rounded-lg border border-[#E2E8F0] bg-white p-2.5 lg:col-span-5">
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

              <div className="mt-2 grid grid-cols-2 gap-3 font-mono">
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

          {/* Shaded Buffer Gap Bar — 2-Second Risk Visual */}
          <div className="mt-2.5 border-t border-slate-200/80 pt-2">
            <div className="mb-1 flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] font-medium text-slate-600">
              <span>
                TRANSFER WINDOW ({evaluation.scheduledGapMin}m SCHEDULED GAP)
              </span>
              <span style={{ color: style.hex }} className="font-bold">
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
                  title={`Remaining effective buffer: ${evaluation.effectiveBufferMin}m`}
                />
              )}
            </div>

            {/* +30m / +60m / +90m Fog-Persistence Forecast Micro-Strip */}
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[10px]">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 font-bold text-slate-700">
                  <Eye className="h-3 w-3 text-[#4F46E5]" />
                  IMD VIS {forecast.visibilityMeters}m
                </span>
                <span className="font-semibold text-slate-600">
                  FOG FORECAST:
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
                ESCALATION: {forecast.riskEscalationWindow}
              </span>
            </div>
          </div>
        </div>

        {/* Tactile Simulation Controls & Formula Audit Button */}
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
              className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1 font-mono text-xs font-medium text-[#475569] transition-all hover:border-slate-400 hover:text-[#0F172A] active:scale-[0.96] disabled:opacity-40"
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
            Formula &amp; Event Audit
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
              />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.article>
  );
}
