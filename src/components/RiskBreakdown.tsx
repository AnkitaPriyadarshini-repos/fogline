"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Terminal, X } from "lucide-react";
import {
  formatAuditTimestamp,
  formatIstTime,
  formatSignedMinutes,
  STATUS_STYLES,
} from "@/lib/format";
import type { TripRecord } from "@/lib/types";

interface RiskBreakdownProps {
  trip: TripRecord | null;
  onClose: () => void;
}

export function RiskBreakdown({ trip, onClose }: RiskBreakdownProps) {
  return (
    <AnimatePresence>
      {trip && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-[#111111]/30 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-label="Transparent risk breakdown and event audit trail"
        >
          <div className="flex-1" onClick={onClose} />
          <motion.aside
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ duration: 0.22, ease: "easeOut" }}
            className="flex h-full w-full max-w-xl flex-col border-l border-[#E2E2DD] bg-[#FFFFFF] shadow-xl"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-[#E2E2DD] px-5 py-4">
              <div>
                <div className="font-mono text-[11px] uppercase tracking-wider text-[#5C5C57]">
                  TRANSPARENT RISK ENGINE · AUDIT DRAWER
                </div>
                <h3 className="mt-0.5 font-mono text-base font-bold text-[#111111]">
                  {trip.corridorLabel}
                </h3>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="border border-[#E2E2DD] p-1.5 text-[#5C5C57] transition-colors hover:border-[#111111] hover:text-[#111111]"
                aria-label="Close drawer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-6 overflow-y-auto p-5">
              {/* Step-by-Step Mathematical Formula */}
              <section>
                <div className="mb-2.5 flex items-center justify-between">
                  <h4 className="font-mono text-xs font-bold uppercase tracking-wider text-[#111111]">
                    1. Deterministic Buffer & Risk Derivation
                  </h4>
                  <span
                    className={`border px-2 py-0.5 font-mono text-[11px] font-bold ${
                      STATUS_STYLES[trip.evaluation.status].badgeBg
                    } ${STATUS_STYLES[trip.evaluation.status].badgeText} ${
                      STATUS_STYLES[trip.evaluation.status].badgeBorder
                    }`}
                  >
                    {trip.evaluation.status}
                  </span>
                </div>

                <div className="divide-y divide-[#E2E2DD] border border-[#E2E2DD] bg-[#F7F7F5] font-mono text-xs">
                  <div className="p-3">
                    <div className="text-[11px] text-[#5C5C57]">
                      SCHEDULED TRANSFER GAP
                    </div>
                    <div className="mt-1 flex items-center justify-between text-[#111111]">
                      <span>
                        leg2Dep ({formatIstTime(trip.leg2.scheduledDep)}) − leg1Arr (
                        {formatIstTime(trip.leg1.scheduledArr)})
                      </span>
                      <span className="font-bold">
                        {trip.evaluation.scheduledGapMin}m
                      </span>
                    </div>
                  </div>

                  <div className="p-3">
                    <div className="text-[11px] text-[#5C5C57]">
                      EFFECTIVE BUFFER FORMULA
                    </div>
                    <div className="mt-1 text-[11px] text-[#5C5C57]">
                      (leg2Dep − (leg1Arr + currentDelayMin)) − stationTransferMin
                    </div>
                    <div className="mt-1 flex items-center justify-between text-[#111111]">
                      <span>
                        ({trip.evaluation.scheduledGapMin} − {trip.currentDelayMin}) −{" "}
                        {trip.stationTransferMin}
                      </span>
                      <span className="font-bold">
                        {formatSignedMinutes(trip.evaluation.effectiveBufferMin)}
                      </span>
                    </div>
                  </div>

                  <div className="p-3">
                    <div className="text-[11px] text-[#5C5C57]">
                      PERSONAL RISK MARGIN
                    </div>
                    <div className="mt-1 text-[11px] text-[#5C5C57]">
                      effectiveBufferMin − personalBufferMin
                    </div>
                    <div className="mt-1 flex items-center justify-between text-[#111111]">
                      <span>
                        {trip.evaluation.effectiveBufferMin} − {trip.personalBufferMin}
                      </span>
                      <span
                        className="font-bold"
                        style={{
                          color: STATUS_STYLES[trip.evaluation.status].hex,
                        }}
                      >
                        {formatSignedMinutes(trip.evaluation.netMarginMin)}
                      </span>
                    </div>
                  </div>

                  <div className="p-3">
                    <div className="text-[11px] text-[#5C5C57]">
                      CLASSIFICATION THRESHOLDS
                    </div>
                    <div className="mt-1 grid grid-cols-3 gap-1.5 text-[10px]">
                      <div className="border border-[#0F7A4A]/30 bg-white px-2 py-1 text-[#0F7A4A]">
                        SAFE: ≥ 20m
                      </div>
                      <div className="border border-[#C27803]/30 bg-white px-2 py-1 text-[#C27803]">
                        WATCH: 0–19m
                      </div>
                      <div className="border border-[#C81E1E]/30 bg-white px-2 py-1 text-[#C81E1E]">
                        MISS: &lt; 0m
                      </div>
                    </div>
                  </div>

                  <div className="p-3">
                    <div className="text-[11px] text-[#5C5C57]">
                      FOG-WEIGHTED RISK SCORE (0.00 – 1.00)
                    </div>
                    <div className="mt-1 text-[11px] text-[#5C5C57]">
                      clamp(sigmoid((netMargin − 6) / 11) × fogMultiplier, 0, 1)
                    </div>
                    <div className="mt-1 flex items-center justify-between text-[#111111]">
                      <span>
                        {trip.evaluation.baseSigmoidScore.toFixed(2)} ×{" "}
                        {trip.fogSeverityMultiplier.toFixed(2)} ({trip.fogCorridorLevel})
                      </span>
                      <span className="font-bold">
                        {trip.evaluation.riskScore.toFixed(2)}
                      </span>
                    </div>
                  </div>
                </div>
              </section>

              {/* Event Audit Trail */}
              <section>
                <div className="mb-2.5 flex items-center gap-2">
                  <Terminal className="h-3.5 w-3.5 text-[#111111]" />
                  <h4 className="font-mono text-xs font-bold uppercase tracking-wider text-[#111111]">
                    2. Event-Driven Execution Audit Trail
                  </h4>
                </div>

                <div className="divide-y divide-[#E2E2DD] border border-[#E2E2DD]">
                  {trip.auditTrail.map((evt) => (
                    <div key={evt.id} className="p-3 font-mono text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="border border-[#E2E2DD] bg-[#F7F7F5] px-1.5 py-0.5 text-[10px] font-bold text-[#111111]">
                            {evt.source}
                          </span>
                          <span className="font-semibold text-[#111111]">
                            {evt.action}
                          </span>
                        </div>
                        <span
                          className={`text-[10px] font-bold ${
                            evt.status === "ALERT"
                              ? "text-[#C81E1E]"
                              : evt.status === "SUPPRESSED"
                                ? "text-[#C27803]"
                                : "text-[#0F7A4A]"
                          }`}
                        >
                          {evt.status} · {formatAuditTimestamp(evt.timestamp)}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] leading-relaxed text-[#5C5C57]">
                        {evt.detail}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
