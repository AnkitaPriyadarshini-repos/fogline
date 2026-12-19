"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Radio, Send, X } from "lucide-react";
import { useEffect, useState } from "react";
import type { IngestionSource } from "@/lib/types";

export interface WebhookPayload {
  trainNo: string;
  stationCode: string;
  delayMin: number;
  visibilityMeters: number;
  source: IngestionSource;
}

interface WebhookModalProps {
  open: boolean;
  onClose: () => void;
  onSubmitWebhook: (
    rawBody: string,
    payload: WebhookPayload,
    signatureHeader?: string
  ) => Promise<void>;
}

async function signBodyHexBrowser(rawBody: string, secret: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await window.crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await window.crypto.subtle.sign("HMAC", key, enc.encode(rawBody));
  const hex = Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return `sha256=${hex}`;
}

const PRESETS: Array<{ label: string; payload: WebhookPayload }> = [
  {
    label: "NTES · 12278 @ HWH (+55m · 65m Fog)",
    payload: {
      trainNo: "12278",
      stationCode: "HWH",
      delayMin: 55,
      visibilityMeters: 65,
      source: "NTES",
    },
  },
  {
    label: "RailYatri · 12305 @ CNB (+75m · 40m Fog)",
    payload: {
      trainNo: "12305",
      stationCode: "CNB",
      delayMin: 75,
      visibilityMeters: 40,
      source: "RailYatri",
    },
  },
  {
    label: "IMD_WEBHOOK · 12229 @ MB (+95m · 30m Vis)",
    payload: {
      trainNo: "12229",
      stationCode: "MB",
      delayMin: 95,
      visibilityMeters: 30,
      source: "IMD_WEBHOOK",
    },
  },
];

export function WebhookModal({
  open,
  onClose,
  onSubmitWebhook,
}: WebhookModalProps) {
  const [payload, setPayload] = useState<WebhookPayload>(PRESETS[0].payload);
  const [signingSecret, setSigningSecret] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  async function handleFire(e: React.FormEvent) {
    e.preventDefault();
    setSending(true);
    setError(null);
    try {
      const rawBody = JSON.stringify(payload);
      const signatureHeader = signingSecret.trim()
        ? await signBodyHexBrowser(rawBody, signingSecret.trim())
        : undefined;
      await onSubmitWebhook(rawBody, payload, signatureHeader);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Webhook ingest failed");
    } finally {
      setSending(false);
    }
  }

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1220]/55 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label="Live NTES and RailYatri Webhook Simulator"
        >
          <div className="fixed inset-0" onClick={onClose} />
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: 0.18 }}
            className="relative z-10 w-full max-w-xl overflow-hidden rounded-2xl border border-[#E2E8F0] bg-[#FFFFFF] shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-white/10 bg-[#0B1220] px-5 py-4 text-white">
              <div>
                <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-wider text-slate-300">
                  <Radio className="h-3.5 w-3.5 text-[#F59E0B]" />
                  <span>POST /API/WEBHOOK · SIGNED TELEMETRY</span>
                </div>
                <h2 className="mt-0.5 text-base font-bold text-white">
                  Signed Generic Webhook Endpoint
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-white/15 bg-white/10 p-1.5 text-slate-200 hover:bg-white/20 hover:text-white"
                aria-label="Close webhook simulator"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleFire} className="space-y-4 p-5 text-xs">
              {error && (
                <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 font-mono text-xs text-[#DC2626]">
                  {error}
                </div>
              )}

              <div>
                <div className="mb-2 font-mono text-[10px] font-bold uppercase tracking-wider text-slate-600">
                  One-Click Telemetry Presets
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => setPayload(preset.payload)}
                      className={`rounded-lg border px-2.5 py-1.5 font-mono text-[11px] font-semibold transition-colors ${
                        payload.trainNo === preset.payload.trainNo &&
                        payload.source === preset.payload.source
                          ? "border-[#4F46E5] bg-[#EEF2FF] text-[#4F46E5]"
                          : "border-[#E2E8F0] bg-[#F8FAFC] text-slate-700 hover:border-slate-400"
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <label className="block">
                  <span className="font-mono text-[10px] uppercase text-slate-600">
                    Ingestion Source
                  </span>
                  <select
                    value={payload.source}
                    onChange={(e) =>
                      setPayload({
                        ...payload,
                        source: e.target.value as IngestionSource,
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 font-mono text-xs text-[#0F172A]"
                  >
                    <option value="NTES">NTES</option>
                    <option value="RailYatri">RailYatri</option>
                    <option value="IMD_WEBHOOK">IMD_WEBHOOK</option>
                  </select>
                </label>

                <label className="block">
                  <span className="font-mono text-[10px] uppercase text-slate-600">
                    Train Number
                  </span>
                  <input
                    required
                    value={payload.trainNo}
                    onChange={(e) =>
                      setPayload({ ...payload, trainNo: e.target.value })
                    }
                    className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 font-mono text-xs text-[#0F172A]"
                  />
                </label>

                <label className="block">
                  <span className="font-mono text-[10px] uppercase text-slate-600">
                    Station Code
                  </span>
                  <input
                    required
                    value={payload.stationCode}
                    onChange={(e) =>
                      setPayload({
                        ...payload,
                        stationCode: e.target.value.toUpperCase(),
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 font-mono text-xs text-[#0F172A]"
                  />
                </label>

                <label className="block">
                  <span className="font-mono text-[10px] uppercase text-slate-600">
                    Delay (min)
                  </span>
                  <input
                    required
                    type="number"
                    min={0}
                    value={payload.delayMin}
                    onChange={(e) =>
                      setPayload({
                        ...payload,
                        delayMin: Number(e.target.value),
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 font-mono text-xs text-[#0F172A]"
                  />
                </label>

                <label className="block sm:col-span-2">
                  <span className="font-mono text-[10px] uppercase text-slate-600">
                    IMD Visibility (meters)
                  </span>
                  <input
                    required
                    type="number"
                    min={10}
                    max={2000}
                    value={payload.visibilityMeters}
                    onChange={(e) =>
                      setPayload({
                        ...payload,
                        visibilityMeters: Number(e.target.value),
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 font-mono text-xs text-[#0F172A]"
                  />
                </label>
              </div>

              <label className="block">
                <span className="font-mono text-[10px] uppercase text-slate-600">
                  WEBHOOK_SECRET (optional — leave blank to test 401 fail-closed rejection)
                </span>
                <input
                  type="password"
                  value={signingSecret}
                  onChange={(e) => setSigningSecret(e.target.value)}
                  placeholder="Enter WEBHOOK_SECRET to sign X-Fogline-Signature via SHA-256"
                  className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 font-mono text-xs text-[#0F172A] placeholder:text-slate-400"
                />
              </label>

              <div className="rounded-xl border border-[#E2E8F0] bg-[#0B1220] p-3 font-mono text-[11px] text-slate-200">
                <div className="mb-1 flex flex-wrap items-center justify-between gap-2 text-[10px] uppercase tracking-wider text-slate-400">
                  <span>JSON Webhook Payload Preview</span>
                  <span className="text-amber-300">
                    {signingSecret.trim()
                      ? "X-Fogline-Signature: will sign HMAC-SHA256"
                      : "Unsigned (expects 401 Unauthorized)"}
                  </span>
                </div>
                <pre className="overflow-x-auto text-emerald-300">
                  {JSON.stringify(payload, null, 2)}
                </pre>
                <div className="mt-2 border-t border-white/10 pt-2 text-[10px] text-slate-400">
                  Endpoint: <code className="text-slate-200">POST /api/webhook</code>{" "}
                  (alias <code className="text-slate-200">/api/ingest/webhook</code>) ·{" "}
                  <strong className="text-rose-300">Fail-closed (401 Unauthorized)</strong>{" "}
                  unless <code className="text-slate-200">WEBHOOK_SECRET</code> matches{" "}
                  <code className="text-slate-200">X-Fogline-Signature</code>.
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-[#E2E8F0] pt-3.5">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-1.5 font-mono text-xs text-slate-600 hover:border-slate-400"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={sending}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#4F46E5] px-4 py-1.5 font-mono text-xs font-semibold text-white shadow-sm hover:bg-[#4338CA] disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                  {sending
                    ? "Sending..."
                    : signingSecret.trim()
                      ? "Fire Signed Webhook"
                      : "Test Fail-Closed (401)"}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
