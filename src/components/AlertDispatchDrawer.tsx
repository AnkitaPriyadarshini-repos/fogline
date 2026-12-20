"use client";

import { AnimatePresence, motion } from "framer-motion";
import {
  BellRing,
  CheckCircle2,
  Globe,
  MessageCircle,
  MessageSquare,
  ShieldCheck,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import {
  ALERT_CHANNELS,
  ALERT_LANGUAGES,
  formatLocalizedAlert,
  type AlertChannel,
  type AlertLanguage,
} from "@/lib/alert-localization";
import { formatAuditTimestamp } from "@/lib/format";
import { buildWhatsAppShareUrl } from "@/lib/ics-export";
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
  const [channel, setChannel] = useState<AlertChannel>("EMAIL");
  const [language, setLanguage] = useState<AlertLanguage>("en");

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
                  <span>MULTI-CHANNEL &amp; REGIONAL DISPATCH LOG</span>
                </div>
                <h3 className="mt-1 flex items-center gap-2 font-mono text-base font-bold text-white">
                  <BellRing className="h-4 w-4 text-rose-400" />
                  SNS / SMS / WhatsApp Alert Log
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

            {/* Channel & Language Selector Bar */}
            <div className="space-y-2.5 border-b border-[#E2E8F0] bg-[#F8FAFC] px-5 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-slate-600">
                  <MessageSquare className="h-3.5 w-3.5 text-[#4F46E5]" />
                  Channel
                </span>
                <div className="flex flex-wrap gap-1">
                  {ALERT_CHANNELS.map((ch) => (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => setChannel(ch.id)}
                      className={`rounded-md border px-2 py-1 font-mono text-[11px] font-semibold transition-colors ${
                        channel === ch.id
                          ? "border-[#0B1220] bg-[#0B1220] text-white"
                          : "border-[#E2E8F0] bg-white text-slate-700 hover:border-slate-400"
                      }`}
                    >
                      {ch.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-slate-600">
                  <Globe className="h-3.5 w-3.5 text-[#059669]" />
                  Language
                </span>
                <div className="flex flex-wrap gap-1">
                  {ALERT_LANGUAGES.map((lang) => (
                    <button
                      key={lang.id}
                      type="button"
                      onClick={() => setLanguage(lang.id)}
                      className={`rounded-md border px-2 py-1 font-mono text-[11px] font-semibold transition-colors ${
                        language === lang.id
                          ? "border-[#4F46E5] bg-[#EEF2FF] text-[#4F46E5]"
                          : "border-[#E2E8F0] bg-white text-slate-700 hover:border-slate-400"
                      }`}
                    >
                      {lang.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="font-mono text-[10px] text-slate-600">
                FAIL-SAFE RULE: Live AWS SNS publishes to <span className="font-semibold text-[#0F172A]">fogline-alerts</span> only on MISS_LIKELY transition or ≥30m worsening (global demo publish cap: <span className="font-semibold text-[#0F172A]">10 alerts/hr</span>; UI surfaces &ldquo;Demo publish cap reached&rdquo; when hit).
              </div>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto p-5">
              {alerts.length === 0 ? (
                <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-6 text-center font-mono text-xs text-slate-600">
                  No SNS events recorded yet. Simulate +45m fog delay or send a signed webhook payload to trigger MISS_LIKELY dispatch.
                </div>
              ) : (
                alerts.map((alert) => {
                  const localized = formatLocalizedAlert(
                    alert,
                    channel,
                    language
                  );
                  return (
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
                              {alert.dedupeMethod ?? "DEDUPLICATED — cooldown active"}
                            </span>
                          ) : alert.transport === "DEMO_SEED" || alert.isSeeded ? (
                            <span className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                              DEMO_SEED · Baseline Fixture
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-md border border-[#FECACA] bg-[#FEF2F2] px-2 py-0.5 text-[10px] font-bold text-[#DC2626]">
                              <CheckCircle2 className="h-3 w-3" />
                              {alert.dedupeMethod
                                ? `${alert.dedupeMethod} · ${alert.transport}`
                                : `SENT · ${alert.transport}`}
                            </span>
                          )}
                          <span className="font-bold text-[#0F172A]">
                            {alert.corridorLabel}
                          </span>
                        </div>
                        <span className="text-[11px] tabular-nums text-slate-600">
                          {formatAuditTimestamp(alert.dispatchedAt)} IST
                        </span>
                      </div>

                      <div className="mt-2.5 space-y-1 text-[11px]">
                        <div className="text-slate-600">
                          SNS MESSAGE ID:{" "}
                          <span className="font-semibold tabular-nums text-[#0F172A]">
                            {alert.suppressed
                              ? "Suppressed (cooldown active)"
                              : alert.transport === "DEMO_SEED" || alert.isSeeded
                                ? "N/A (DEMO_SEED baseline fixture)"
                                : alert.snsMessageId ?? "Pending SNS receipt"}
                          </span>
                        </div>
                        <div className="text-slate-600">
                          DEDUP KEY:{" "}
                          <span className="font-semibold text-[#0F172A]">
                            {alert.deduplicationKey}
                          </span>
                        </div>
                        <div className="text-slate-600">
                          REASON:{" "}
                          <span className="text-[#0F172A]">{alert.reason}</span>
                        </div>
                        <div className="text-slate-600">
                          RECIPIENT:{" "}
                          <span className="text-[#0F172A]">
                            {alert.recipientEmail}
                          </span>
                        </div>
                      </div>

                      {!alert.suppressed && (
                        <div
                          className={`mt-3 rounded-lg border p-3 text-[11px] ${
                            channel === "WHATSAPP"
                              ? "border-emerald-200 bg-emerald-50/60"
                              : channel === "SMS"
                                ? "border-indigo-200 bg-indigo-50/50"
                                : "border-[#E2E8F0] bg-[#F8FAFC]"
                          }`}
                        >
                          <div className="font-bold text-[#0F172A]">
                            {localized.header}
                          </div>
                          <pre className="mt-1.5 whitespace-pre-wrap font-mono text-[11px] leading-relaxed text-slate-700">
                            {localized.body}
                          </pre>
                          <div className="mt-2.5 flex justify-end border-t border-slate-200/70 pt-2">
                            <a
                              href={buildWhatsAppShareUrl(
                                `${localized.header}\n${localized.body}`
                              )}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 rounded-md border border-emerald-300 bg-emerald-50 px-2.5 py-1 font-mono text-[10px] font-bold text-emerald-800 hover:bg-emerald-100"
                            >
                              <MessageCircle className="h-3 w-3 text-emerald-600" />
                              Send via WhatsApp
                            </a>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
