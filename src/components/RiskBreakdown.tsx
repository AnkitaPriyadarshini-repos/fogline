"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Terminal, X } from "lucide-react";
import { useEffect } from "react";
import {
  AWS_SOURCE_BADGE_STYLES,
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
  useEffect(() => {
    if (!trip) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [trip, onClose]);

  return (
    <AnimatePresence>
      {trip && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-[#0B1220]/45 backdrop-blur-[2px]"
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
            className="flex h-full w-full max-w-xl flex-col border-l border-[#E2E8F0] bg-[#FFFFFF] shadow-2xl"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-[#E2E8F0] bg-[#0B1220] px-5 py-4 text-white">
              <div>
                <div className="font-mono text-[11px] uppercase tracking-wider text-slate-300">
                  TRANSPARENT RISK ENGINE · AUDIT DRAWER
                </div>
                <h3 className="mt-0.5 font-mono text-base font-bold text-white">
                  {trip.corridorLabel}
                </h3>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-white/15 bg-white/10 p-1.5 text-slate-200 transition-colors hover:bg-white/20 hover:text-white"
                aria-label="Close drawer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-6 overflow-y-auto p-5">
              {/* Step-by-Step Mathematical Formula */}
              <section>
                <div className="mb-2.5 flex items-center justify-between">
                  <h4 className="font-mono text-xs font-bold uppercase tracking-wider text-[#0F172A]">
                    1. Deterministic Buffer &amp; Risk Derivation
                  </h4>
                  <span
                    className={`rounded-lg border px-2.5 py-0.5 font-mono text-[11px] font-bold ${
                      STATUS_STYLES[trip.evaluation.status].badgeBg
                    } ${STATUS_STYLES[trip.evaluation.status].badgeText} ${
                      STATUS_STYLES[trip.evaluation.status].badgeBorder
                    }`}
                  >
                    {STATUS_STYLES[trip.evaluation.status].label}
                  </span>
                </div>

                <div className="divide-y divide-[#E2E8F0] overflow-hidden rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] font-mono text-xs">
                  <div className="p-3.5">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[#475569]">
                      SCHEDULED TRANSFER GAP
                    </div>
                    <div className="mt-1 flex items-center justify-between text-[#0F172A]">
                      <span>
                        leg2Dep ({formatIstTime(trip.leg2.scheduledDep)}) − leg1Arr (
                        {formatIstTime(trip.leg1.scheduledArr)})
                      </span>
                      <span className="font-bold">
                        {trip.evaluation.scheduledGapMin}m
                      </span>
                    </div>
                  </div>

                  <div className="p-3.5">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[#475569]">
                      EFFECTIVE BUFFER FORMULA
                    </div>
                    <div className="mt-1 text-[11px] text-[#475569]">
                      (leg2Dep − (leg1Arr + currentDelayMin)) − stationTransferMin
                    </div>
                    <div className="mt-1 flex items-center justify-between text-[#0F172A]">
                      <span>
                        ({trip.evaluation.scheduledGapMin} − {trip.currentDelayMin}) −{" "}
                        {trip.stationTransferMin}
                      </span>
                      <span className="font-bold">
                        {formatSignedMinutes(trip.evaluation.effectiveBufferMin)}
                      </span>
                    </div>
                  </div>

                  <div className="p-3.5">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[#475569]">
                      PERSONAL RISK MARGIN
                    </div>
                    <div className="mt-1 text-[11px] text-[#475569]">
                      effectiveBufferMin − personalBufferMin
                    </div>
                    <div className="mt-1 flex items-center justify-between text-[#0F172A]">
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

                  <div className="p-3.5">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[#475569]">
                      CLASSIFICATION THRESHOLDS
                    </div>
                    <div className="mt-1.5 grid grid-cols-3 gap-2 text-[10px] font-semibold">
                      <div className="rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] px-2 py-1.5 text-center text-[#059669]">
                        SAFE: ≥ 20m
                      </div>
                      <div className="rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-2 py-1.5 text-center text-[#D97706]">
                        WATCH: 0–19m
                      </div>
                      <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-2 py-1.5 text-center text-[#DC2626]">
                        MISS: &lt; 0m
                      </div>
                    </div>
                  </div>

                  <div className="p-3.5">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[#475569]">
                      FOG-WEIGHTED RISK SCORE (0.00 – 1.00)
                    </div>
                    <div className="mt-1 text-[11px] text-[#475569]">
                      clamp(sigmoid((netMargin − 6) / 11) × fogMultiplier, 0, 1)
                    </div>
                    <div className="mt-1 flex items-center justify-between text-[#0F172A]">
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
                  <Terminal className="h-4 w-4 text-[#F59E0B]" />
                  <h4 className="font-mono text-xs font-bold uppercase tracking-wider text-[#0F172A]">
                    2. Event-Driven AWS Audit Trail
                  </h4>
                </div>

                <div className="divide-y divide-[#E2E8F0] overflow-hidden rounded-xl border border-[#E2E8F0]">
                  {trip.auditTrail.map((evt) => (
                    <div key={evt.id} className="bg-white p-3.5 font-mono text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${
                              AWS_SOURCE_BADGE_STYLES[evt.source] ??
                              "border-slate-200 bg-slate-100 text-slate-700"
                            }`}
                          >
                            {evt.source}
                          </span>
                          <span className="font-semibold text-[#0F172A]">
                            {evt.action}
                          </span>
                        </div>
                        <span
                          className={`text-[10px] font-bold ${
                            evt.status === "ALERT"
                              ? "text-[#DC2626]"
                              : evt.status === "SUPPRESSED"
                                ? "text-[#D97706]"
                                : "text-[#059669]"
                          }`}
                        >
                          {evt.status} · {formatAuditTimestamp(evt.timestamp)}
                        </span>
                      </div>
                      <p className="mt-1.5 text-[11px] leading-relaxed text-[#475569]">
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
