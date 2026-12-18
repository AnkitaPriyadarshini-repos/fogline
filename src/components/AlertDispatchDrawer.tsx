"use client";

import { AnimatePresence, motion } from "framer-motion";
import { BellRing, CheckCircle2, ShieldCheck, X } from "lucide-react";
import { useEffect } from "react";
import { formatAuditTimestamp } from "@/lib/format";
import type { AlertDispatchRecord } from "@/lib/types";

interface AlertDispatchDrawerProps {
  open: boolean;
  alerts: AlertDispatchRecord[];
  onClose: () => void;
}

export function AlertDispatchDrawer({
  open,
  alerts,
  onClose,
}: AlertDispatchDrawerProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-[#0B1220]/45 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label="SNS Alert Dispatch Log"
        >
          <div className="flex-1" onClick={onClose} />
          <motion.aside
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ duration: 0.22, ease: "easeOut" }}
            className="flex h-full w-full max-w-xl flex-col border-l border-[#E2E8F0] bg-[#FFFFFF] shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#E2E8F0] bg-[#0B1220] px-5 py-4 text-white">
              <div>
                <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-wider text-slate-300">
                  <span className="rounded border border-amber-400/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                    AWS SNS
                  </span>
                  <span>TOPIC: fogline-alerts · DEDUPLICATION ENGINE</span>
                </div>
                <h3 className="mt-1 flex items-center gap-2 font-mono text-base font-bold text-white">
                  <BellRing className="h-4 w-4 text-rose-400" />
                  SNS Alert Dispatch Log
                </h3>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-white/15 bg-white/10 p-1.5 text-slate-200 transition-colors hover:bg-white/20 hover:text-white"
                aria-label="Close SNS Alert Log"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="border-b border-[#E2E8F0] bg-[#F8FAFC] px-5 py-2.5 font-mono text-[11px] text-[#475569]">
              FAIL-SAFE RULE: Publish only on transition into MISS_LIKELY or ≥30m delay worsening. Repeated polls are suppressed.
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto p-5">
              {alerts.length === 0 ? (
                <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-6 text-center font-mono text-xs text-[#475569]">
                  No SNS events recorded yet. Simulate +45m fog delay on a corridor to trigger MISS_LIKELY dispatch.
                </div>
              ) : (
                alerts.map((alert) => (
                  <div
                    key={alert.id}
                    className={`rounded-xl border p-4 font-mono text-xs shadow-sm ${
                      alert.suppressed
                        ? "border-[#E2E8F0] bg-[#F8FAFC]"
                        : "border-[#FECACA] bg-white"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        {alert.suppressed ? (
                          <span className="inline-flex items-center gap-1 rounded-md border border-[#FDE68A] bg-[#FFFBEB] px-2 py-0.5 text-[10px] font-bold text-[#D97706]">
                            <ShieldCheck className="h-3 w-3" />
                            DEDUPLICATED (SUPPRESSED)
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-md border border-[#FECACA] bg-[#FEF2F2] px-2 py-0.5 text-[10px] font-bold text-[#DC2626]">
                            <CheckCircle2 className="h-3 w-3" />
                            PUBLISHED · {alert.transport}
                          </span>
                        )}
                        <span className="font-bold text-[#0F172A]">
                          {alert.corridorLabel}
                        </span>
                      </div>
                      <span className="text-[11px] text-[#475569]">
                        {formatAuditTimestamp(alert.dispatchedAt)} IST
                      </span>
                    </div>

                    <div className="mt-2.5 space-y-1 text-[11px]">
                      <div className="text-[#475569]">
                        DEDUP KEY:{" "}
                        <span className="font-semibold text-[#0F172A]">
                          {alert.deduplicationKey}
                        </span>
                      </div>
                      <div className="text-[#475569]">
                        REASON:{" "}
                        <span className="text-[#0F172A]">{alert.reason}</span>
                      </div>
                      <div className="text-[#475569]">
                        RECIPIENT:{" "}
                        <span className="text-[#0F172A]">
                          {alert.recipientEmail}
                        </span>
                      </div>
                    </div>

                    {!alert.suppressed && (
                      <div className="mt-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-[11px]">
                        <div className="font-bold text-[#0F172A]">
                          {alert.subject}
                        </div>
                        <pre className="mt-1.5 whitespace-pre-wrap font-mono text-[10px] leading-relaxed text-[#475569]">
                          {alert.bodyPreview}
                        </pre>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
