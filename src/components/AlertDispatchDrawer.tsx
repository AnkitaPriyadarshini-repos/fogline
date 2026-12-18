"use client";

import { AnimatePresence, motion } from "framer-motion";
import { BellRing, CheckCircle2, ShieldCheck, X } from "lucide-react";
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
  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-[#111111]/30 backdrop-blur-[1px]"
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
            className="flex h-full w-full max-w-xl flex-col border-l border-[#E2E2DD] bg-[#FFFFFF] shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-[#E2E2DD] px-5 py-4">
              <div>
                <div className="font-mono text-[11px] uppercase tracking-wider text-[#5C5C57]">
                  TOPIC: fogline-alerts · DEDUPLICATION ENGINE
                </div>
                <h3 className="mt-0.5 flex items-center gap-2 font-mono text-base font-bold text-[#111111]">
                  <BellRing className="h-4 w-4 text-[#C81E1E]" />
                  SNS Alert Dispatch Log
                </h3>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="border border-[#E2E2DD] p-1.5 text-[#5C5C57] transition-colors hover:border-[#111111] hover:text-[#111111]"
                aria-label="Close SNS Alert Log"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="border-b border-[#E2E2DD] bg-[#F7F7F5] px-5 py-2.5 font-mono text-[11px] text-[#5C5C57]">
              FAIL-SAFE RULE: Publish only on transition into MISS_LIKELY or ≥30m delay worsening. Repeated polls are suppressed.
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto p-5">
              {alerts.length === 0 ? (
                <div className="border border-[#E2E2DD] bg-[#F7F7F5] p-6 text-center font-mono text-xs text-[#5C5C57]">
                  No SNS events recorded yet. Simulate +45m fog delay on a corridor to trigger MISS_LIKELY dispatch.
                </div>
              ) : (
                alerts.map((alert) => (
                  <div
                    key={alert.id}
                    className={`border p-3.5 font-mono text-xs ${
                      alert.suppressed
                        ? "border-[#E2E2DD] bg-[#F7F7F5]"
                        : "border-[#C81E1E]/40 bg-white"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        {alert.suppressed ? (
                          <span className="inline-flex items-center gap-1 border border-[#C27803]/40 bg-[#C27803]/10 px-2 py-0.5 text-[10px] font-bold text-[#C27803]">
                            <ShieldCheck className="h-3 w-3" />
                            DEDUPLICATED (SUPPRESSED)
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 border border-[#C81E1E]/40 bg-[#C81E1E]/10 px-2 py-0.5 text-[10px] font-bold text-[#C81E1E]">
                            <CheckCircle2 className="h-3 w-3" />
                            PUBLISHED · {alert.transport}
                          </span>
                        )}
                        <span className="font-bold text-[#111111]">
                          {alert.corridorLabel}
                        </span>
                      </div>
                      <span className="text-[11px] text-[#5C5C57]">
                        {formatAuditTimestamp(alert.dispatchedAt)} IST
                      </span>
                    </div>

                    <div className="mt-2 space-y-1 text-[11px]">
                      <div className="text-[#5C5C57]">
                        DEDUP KEY:{" "}
                        <span className="text-[#111111]">
                          {alert.deduplicationKey}
                        </span>
                      </div>
                      <div className="text-[#5C5C57]">
                        REASON:{" "}
                        <span className="text-[#111111]">{alert.reason}</span>
                      </div>
                      <div className="text-[#5C5C57]">
                        RECIPIENT:{" "}
                        <span className="text-[#111111]">
                          {alert.recipientEmail}
                        </span>
                      </div>
                    </div>

                    {!alert.suppressed && (
                      <div className="mt-2.5 border border-[#E2E2DD] bg-[#F7F7F5] p-2.5 text-[11px]">
                        <div className="font-bold text-[#111111]">
                          {alert.subject}
                        </div>
                        <pre className="mt-1.5 whitespace-pre-wrap font-mono text-[10px] leading-relaxed text-[#5C5C57]">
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
