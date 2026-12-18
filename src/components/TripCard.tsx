"use client";

import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight,
  Calculator,
  CloudFog,
  RotateCcw,
  Train,
} from "lucide-react";
import {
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
  onSimulate: (tripId: string, options: { deltaMin?: number; reset?: boolean }) => void;
  onInspect: (trip: TripRecord) => void;
}

export function TripCard({
  trip,
  isSimulating,
  onSimulate,
  onInspect,
}: TripCardProps) {
  const { evaluation } = trip;
  const style = STATUS_STYLES[evaluation.status];
  const isDelayed = trip.currentDelayMin > 0;

  // Visual progress bar width for net margin / buffer health
  const bufferHealthPct = Math.max(
    4,
    Math.min(100, Math.round(((evaluation.netMarginMin + 40) / 80) * 100))
  );

  return (
    <motion.article
      layout
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: "easeOut" }}
      className="relative border border-[#E2E2DD] bg-[#FFFFFF] transition-colors hover:border-[#C9C9C2]"
    >
      {/* Left 3px Status Rail */}
      <div
        className={`absolute bottom-0 left-0 top-0 w-[3px] transition-colors duration-300 ${style.railClass}`}
        aria-hidden="true"
      />

      <div className="p-4 pl-5 sm:p-5 sm:pl-6">
        {/* Card Header Row */}
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E2E2DD] pb-3.5">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-mono text-base font-bold tracking-tight text-[#111111] sm:text-lg">
                {trip.corridorLabel}
              </h2>
              <span className="border border-[#E2E2DD] bg-[#F7F7F5] px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider text-[#5C5C57]">
                {trip.corridorTag}
              </span>
              <span className="inline-flex items-center gap-1 border border-[#E2E2DD] bg-white px-2 py-0.5 font-mono text-[10px] text-[#5C5C57]">
                <CloudFog className="h-3 w-3" />
                {trip.fogSeverityMultiplier.toFixed(2)}× FOG VOLATILITY
              </span>
            </div>
            <p className="mt-1 font-mono text-[11px] text-[#5C5C57]">
              ID: {trip.id} · ALERT: {trip.alertEmail} · ALERTS SENT:{" "}
              {trip.alertCount}
            </p>
          </div>

          {/* Status Pill + Numeric Risk Score + Effective Buffer */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="border border-[#E2E2DD] bg-[#F7F7F5] px-2.5 py-1 font-mono text-xs">
              <span className="text-[#5C5C57]">EFF. BUFFER </span>
              <span
                className={`font-bold tabular-nums ${
                  evaluation.effectiveBufferMin < 0
                    ? "text-[#C81E1E]"
                    : evaluation.netMarginMin < 20
                      ? "text-[#C27803]"
                      : "text-[#0F7A4A]"
                }`}
              >
                {formatSignedMinutes(evaluation.effectiveBufferMin)}
              </span>
            </div>

            <div className="border border-[#E2E2DD] bg-[#F7F7F5] px-2.5 py-1 font-mono text-xs">
              <span className="text-[#5C5C57]">RISK </span>
              <span className="font-bold tabular-nums text-[#111111]">
                {evaluation.riskScore.toFixed(2)}
              </span>
            </div>

            <motion.span
              key={evaluation.status}
              initial={{ scale: 0.96, opacity: 0.7 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ duration: 0.18 }}
              className={`border px-2.5 py-1 font-mono text-xs font-bold tracking-wider ${style.badgeBg} ${style.badgeText} ${style.badgeBorder}`}
            >
              {style.label}
            </motion.span>
          </div>
        </div>

        {/* Crisp Horizontal Timeline Grid: Leg 1 -> Transfer Node -> Leg 2 */}
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-stretch">
          {/* LEG 1 */}
          <div className="border border-[#E2E2DD] bg-[#F7F7F5]/60 p-3.5 lg:col-span-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Train className="h-3.5 w-3.5 text-[#111111]" />
                <span className="font-mono text-xs font-bold text-[#111111]">
                  LEG 1 · {trip.leg1.trainNumber}
                </span>
                <span className="text-xs font-medium text-[#111111]">
                  {trip.leg1.trainName}
                </span>
              </div>
              <span className="border border-[#E2E2DD] bg-white px-1.5 py-0.5 font-mono text-[10px] text-[#5C5C57]">
                {trip.leg1.platform}
              </span>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-3 font-mono">
              <div>
                <div className="text-[10px] uppercase text-[#5C5C57]">
                  DEP {trip.leg1.fromCode}
                </div>
                <div className="mt-0.5 text-sm font-bold text-[#111111] tabular-nums">
                  {formatIstTime(trip.leg1.scheduledDep)}
                </div>
                <div className="text-[10px] text-[#5C5C57]">
                  {formatIstDateTime(trip.leg1.scheduledDep)}
                </div>
              </div>

              <div>
                <div className="flex items-center gap-1.5 text-[10px] uppercase text-[#5C5C57]">
                  <span>ARR {trip.leg1.toCode}</span>
                  {isDelayed && (
                    <span className="bg-[#C81E1E]/10 px-1 font-bold text-[#C81E1E]">
                      +{trip.currentDelayMin}m
                    </span>
                  )}
                </div>

                <div className="mt-0.5 flex flex-wrap items-baseline gap-2">
                  {isDelayed ? (
                    <>
                      <span className="text-xs text-[#C81E1E] line-through tabular-nums">
                        {formatIstTime(trip.leg1.scheduledArr)}
                      </span>
                      <span className="text-sm font-bold text-[#111111] tabular-nums">
                        {formatIstTime(evaluation.projectedLeg1Arr)}
                      </span>
                    </>
                  ) : (
                    <span className="text-sm font-bold text-[#111111] tabular-nums">
                      {formatIstTime(trip.leg1.scheduledArr)}
                    </span>
                  )}
                </div>
                <div className="text-[10px] text-[#5C5C57]">
                  {isDelayed ? "PROJECTED IST" : "ON SCHEDULE"}
                </div>
              </div>
            </div>
          </div>

          {/* TRANSFER STATION NODE */}
          <div className="flex flex-col justify-between border border-[#E2E2DD] bg-white p-3.5 lg:col-span-2">
            <div className="flex items-center justify-between font-mono text-[10px] uppercase text-[#5C5C57]">
              <span>TRANSFER</span>
              <span className="font-bold text-[#111111]">
                {trip.leg1.toCode}
              </span>
            </div>

            <div className="my-2">
              <div className="flex items-center justify-between font-mono text-[11px]">
                <span className="text-[#5C5C57]">NET MARGIN</span>
                <span
                  className={`font-bold tabular-nums ${
                    evaluation.netMarginMin < 0
                      ? "text-[#C81E1E]"
                      : evaluation.netMarginMin < 20
                        ? "text-[#C27803]"
                        : "text-[#0F7A4A]"
                  }`}
                >
                  {formatSignedMinutes(evaluation.netMarginMin)}
                </span>
              </div>
              <div className="mt-1.5 h-1.5 w-full bg-[#E2E2DD]">
                <div
                  className="h-full transition-all duration-300"
                  style={{
                    width: `${bufferHealthPct}%`,
                    backgroundColor: style.hex,
                  }}
                />
              </div>
            </div>

            <div className="flex items-center justify-between font-mono text-[10px] text-[#5C5C57]">
              <span>XFER {trip.stationTransferMin}m</span>
              <span>PERS {trip.personalBufferMin}m</span>
            </div>
          </div>

          {/* LEG 2 */}
          <div className="border border-[#E2E2DD] bg-[#F7F7F5]/60 p-3.5 lg:col-span-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ArrowRight className="h-3.5 w-3.5 text-[#111111]" />
                <span className="font-mono text-xs font-bold text-[#111111]">
                  LEG 2 · {trip.leg2.trainNumber}
                </span>
                <span className="text-xs font-medium text-[#111111]">
                  {trip.leg2.trainName}
                </span>
              </div>
              <span className="border border-[#E2E2DD] bg-white px-1.5 py-0.5 font-mono text-[10px] text-[#5C5C57]">
                {trip.leg2.platform}
              </span>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-3 font-mono">
              <div>
                <div className="text-[10px] uppercase text-[#5C5C57]">
                  DEP {trip.leg2.fromCode}
                </div>
                <div className="mt-0.5 text-sm font-bold text-[#111111] tabular-nums">
                  {formatIstTime(trip.leg2.scheduledDep)}
                </div>
                <div className="text-[10px] text-[#5C5C57]">
                  {formatIstDateTime(trip.leg2.scheduledDep)}
                </div>
              </div>

              <div>
                <div className="text-[10px] uppercase text-[#5C5C57]">
                  ARR {trip.leg2.toCode}
                </div>
                <div className="mt-0.5 text-sm font-bold text-[#111111] tabular-nums">
                  {formatIstTime(trip.leg2.scheduledArr)}
                </div>
                <div className="text-[10px] text-[#5C5C57]">
                  {formatIstDateTime(trip.leg2.scheduledArr)}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Simulation Controls & Formula Inspection Row */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E2DD] pt-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#5C5C57]">
              Simulate Fog Delay:
            </span>
            {[15, 45, 90].map((delta) => (
              <button
                key={delta}
                type="button"
                disabled={isSimulating}
                onClick={() => onSimulate(trip.id, { deltaMin: delta })}
                className="border border-[#E2E2DD] bg-[#F7F7F5] px-2.5 py-1 font-mono text-xs font-semibold text-[#111111] transition-colors hover:border-[#111111] hover:bg-white disabled:opacity-50"
              >
                +{delta}m{delta === 90 ? " Fog Delay" : ""}
              </button>
            ))}
            <button
              type="button"
              disabled={isSimulating || trip.currentDelayMin === trip.baselineDelayMin}
              onClick={() => onSimulate(trip.id, { reset: true })}
              className="inline-flex items-center gap-1 border border-[#E2E2DD] bg-white px-2.5 py-1 font-mono text-xs text-[#5C5C57] transition-colors hover:border-[#111111] hover:text-[#111111] disabled:opacity-40"
            >
              <RotateCcw className="h-3 w-3" />
              Reset
            </button>
          </div>

          <button
            type="button"
            onClick={() => onInspect(trip)}
            className="inline-flex items-center gap-1.5 border border-[#E2E2DD] bg-white px-3 py-1 font-mono text-xs font-medium text-[#111111] transition-colors hover:border-[#111111]"
          >
            <Calculator className="h-3.5 w-3.5" />
            Formula & Event Audit
          </button>
        </div>

        {/* Automatic Fallback Train Panel when MISS_LIKELY */}
        <AnimatePresence initial={false}>
          {evaluation.status === "MISS_LIKELY" && (
            <motion.div
              key="fallback-panel"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.2 }}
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
