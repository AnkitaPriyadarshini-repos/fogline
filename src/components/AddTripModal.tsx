"use client";

import { AnimatePresence, motion } from "framer-motion";
import { FileText, Plus, Sparkles, X } from "lucide-react";
import { useEffect, useState } from "react";
import { SAMPLE_IRCTC_PNR_SMS } from "@/lib/pnr-parser";
import type { CreateTripInput } from "@/lib/types";

interface AddTripModalProps {
  open: boolean;
  onClose: () => void;
  onCreate: (input: CreateTripInput) => Promise<void>;
}

const DEFAULT_FORM = {
  leg1TrainNumber: "12393",
  leg1TrainName: "Sampoorna Kranti Exp",
  fromCode: "PNBE",
  fromName: "Patna Jn",
  transferCode: "CNB",
  transferName: "Kanpur Central",
  leg1DepLocal: "2026-12-19T19:25",
  leg1ArrLocal: "2026-12-20T02:20",
  leg1Platform: "PF-04",
  leg2TrainNumber: "12033",
  leg2TrainName: "Kanpur–NDLS Shatabdi Exp",
  toCode: "NDLS",
  toName: "New Delhi",
  leg2DepLocal: "2026-12-20T06:00",
  leg2ArrLocal: "2026-12-20T11:20",
  leg2Platform: "PF-01",
  stationTransferMin: 20,
  personalBufferMin: 15,
  initialDelayMin: 15,
  fogCorridorLevel: "SEVERE" as "LOW" | "MODERATE" | "SEVERE",
  alertEmail: "sandbox-recipient@example.invalid",
};

function toIstIso(localDateTime: string): string {
  if (localDateTime.includes("+") || localDateTime.endsWith("Z")) {
    return localDateTime;
  }
  return `${localDateTime}:00+05:30`;
}

function isoToLocalInput(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "2026-12-19T19:25";
  const ist = new Date(d.getTime() + 330 * 60_000);
  return ist.toISOString().slice(0, 16);
}

export function AddTripModal({ open, onClose, onCreate }: AddTripModalProps) {
  const [tab, setTab] = useState<"PNR" | "MANUAL">("PNR");
  const [pnrText, setPnrText] = useState("");
  const [parseSummary, setParseSummary] = useState<string | null>(null);
  const [parsing, setParsing] = useState(false);

  const [form, setForm] = useState(DEFAULT_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  async function handleParsePnr() {
    setParsing(true);
    setError(null);
    setParseSummary(null);
    try {
      const response = await fetch("/api/trips/parse-pnr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: pnrText }),
      });
      const data = (await response.json()) as {
        error?: string;
        parsed?: CreateTripInput;
        summary?: { parserNote: string };
      };
      if (!response.ok || !data.parsed) {
        throw new Error(data.error || "Failed to parse PNR SMS");
      }

      const p = data.parsed;
      setForm({
        leg1TrainNumber: p.leg1TrainNumber,
        leg1TrainName: p.leg1TrainName,
        fromCode: p.fromCode,
        fromName: p.fromName,
        transferCode: p.transferCode,
        transferName: p.transferName,
        leg1DepLocal: isoToLocalInput(p.leg1ScheduledDep),
        leg1ArrLocal: isoToLocalInput(p.leg1ScheduledArr),
        leg1Platform: p.leg1Platform ?? "PF-04",
        leg2TrainNumber: p.leg2TrainNumber,
        leg2TrainName: p.leg2TrainName,
        toCode: p.toCode,
        toName: p.toName,
        leg2DepLocal: isoToLocalInput(p.leg2ScheduledDep),
        leg2ScheduledArr: undefined,
        leg2ArrLocal: isoToLocalInput(p.leg2ScheduledArr),
        leg2Platform: p.leg2Platform ?? "PF-01",
        stationTransferMin: p.stationTransferMin,
        personalBufferMin: p.personalBufferMin,
        initialDelayMin: p.initialDelayMin ?? 15,
        fogCorridorLevel: p.fogCorridorLevel ?? "SEVERE",
        alertEmail: p.alertEmail,
      } as typeof DEFAULT_FORM);

      setParseSummary(data.summary?.parserNote ?? "Parsed IRCTC PNR legs.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "PNR parsing failed");
    } finally {
      setParsing(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await onCreate({
        leg1TrainNumber: form.leg1TrainNumber,
        leg1TrainName: form.leg1TrainName,
        fromCode: form.fromCode,
        fromName: form.fromName,
        transferCode: form.transferCode,
        transferName: form.transferName,
        leg1ScheduledDep: toIstIso(form.leg1DepLocal),
        leg1ScheduledArr: toIstIso(form.leg1ArrLocal),
        leg1Platform: form.leg1Platform,
        leg2TrainNumber: form.leg2TrainNumber,
        leg2TrainName: form.leg2TrainName,
        toCode: form.toCode,
        toName: form.toName,
        leg2ScheduledDep: toIstIso(form.leg2DepLocal),
        leg2ScheduledArr: toIstIso(form.leg2ArrLocal),
        leg2Platform: form.leg2Platform,
        stationTransferMin: Number(form.stationTransferMin),
        personalBufferMin: Number(form.personalBufferMin),
        initialDelayMin: Number(form.initialDelayMin),
        fogCorridorLevel: form.fogCorridorLevel,
        alertEmail: form.alertEmail,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create trip");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1220]/55 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label="Monitor new connecting train corridor"
        >
          <div className="fixed inset-0" onClick={onClose} />
          <motion.div
            initial={{ opacity: 0, scale: 0.98, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: 8 }}
            transition={{ duration: 0.18 }}
            className="relative z-10 max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#E2E8F0] bg-[#FFFFFF] shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#E2E8F0] bg-[#0B1220] px-5 py-4 text-white">
              <div>
                <div className="font-mono text-[11px] uppercase tracking-wider text-slate-300">
                  POST /API/TRIPS · PERSIST TO DYNAMODB (FoglineTrips)
                </div>
                <h2 className="mt-0.5 text-base font-bold text-white">
                  Add Connecting Train Corridor
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-white/15 bg-white/10 p-1.5 text-slate-200 hover:bg-white/20 hover:text-white"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Tabs: Paste PNR / Booking SMS vs Manual Entry */}
            <div className="flex border-b border-[#E2E8F0] bg-[#F8FAFC] px-5 pt-3">
              <button
                type="button"
                onClick={() => setTab("PNR")}
                className={`inline-flex items-center gap-1.5 border-b-2 px-3 pb-2.5 font-mono text-xs font-bold transition-colors ${
                  tab === "PNR"
                    ? "border-[#4F46E5] text-[#4F46E5]"
                    : "border-transparent text-slate-600 hover:text-[#0F172A]"
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                Paste PNR / Booking SMS
              </button>
              <button
                type="button"
                onClick={() => setTab("MANUAL")}
                className={`inline-flex items-center gap-1.5 border-b-2 px-3 pb-2.5 font-mono text-xs font-bold transition-colors ${
                  tab === "MANUAL"
                    ? "border-[#0B1220] text-[#0F172A]"
                    : "border-transparent text-slate-600 hover:text-[#0F172A]"
                }`}
              >
                <FileText className="h-3.5 w-3.5" />
                Manual Entry
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 p-5 text-xs">
              {error && (
                <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 font-mono text-xs text-[#DC2626]">
                  {error}
                </div>
              )}

              {tab === "PNR" && (
                <div className="space-y-3 rounded-xl border border-[#C7D2FE] bg-[#EEF2FF]/60 p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#1E1B4B]">
                      IRCTC PNR / SMS Auto-Parser (`POST /api/trips/parse-pnr`)
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setPnrText(SAMPLE_IRCTC_PNR_SMS);
                        setError(null);
                      }}
                      className="rounded-md border border-[#C7D2FE] bg-white px-2.5 py-1 font-mono text-[11px] font-semibold text-[#4F46E5] hover:bg-[#EEF2FF]"
                    >
                      Load Sample IRCTC SMS
                    </button>
                  </div>

                  <textarea
                    rows={3}
                    value={pnrText}
                    onChange={(e) => setPnrText(e.target.value)}
                    placeholder="Paste IRCTC SMS or booking text (e.g. IRCTC PNR:2419857310 | Leg1: 12393 Sampoorna Kranti PNBE-CNB Dep 19-Dec 19:25 Arr 20-Dec 02:20 | Leg2: 12003 ...)"
                    className="w-full rounded-lg border border-[#C7D2FE] bg-white p-2.5 font-mono text-xs text-[#0F172A] placeholder:text-slate-400 focus:border-[#4F46E5] focus:outline-none"
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      disabled={parsing || !pnrText.trim()}
                      onClick={handleParsePnr}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1220] px-3 py-1.5 font-mono text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                    >
                      <Sparkles className="h-3.5 w-3.5 text-[#F59E0B]" />
                      {parsing ? "Parsing..." : "Parse PNR & Auto-Fill"}
                    </button>

                    {parseSummary && (
                      <span className="font-mono text-[11px] font-semibold text-[#059669]">
                        ✓ {parseSummary}
                      </span>
                    )}
                  </div>
                </div>
              )}

              {/* Leg 1 */}
              <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
                <div className="mb-3 font-mono text-[11px] font-bold uppercase tracking-wider text-[#0F172A]">
                  Leg 1 — Incoming Train
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <label className="block">
                    <span className="font-mono text-[10px] uppercase text-slate-600">
                      Train Number
                    </span>
                    <input
                      required
                      value={form.leg1TrainNumber}
                      onChange={(e) =>
                        setForm({ ...form, leg1TrainNumber: e.target.value })
                      }
                      className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 font-mono text-xs text-[#0F172A] focus:border-[#4F46E5] focus:outline-none"
                    />
                  </label>
                  <label className="block sm:col-span-2">
                    <span className="font-mono text-[10px] uppercase text-slate-600">
                      Train Name
                    </span>
                    <input
                      required
                      value={form.leg1TrainName}
                      onChange={(e) =>
                        setForm({ ...form, leg1TrainName: e.target.value })
                      }
                      className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs text-[#0F172A] focus:border-[#4F46E5] focus:outline-none"
                    />
                  </label>
                  <label className="block">
                    <span className="font-mono text-[10px] uppercase text-slate-600">
                      Origin Code
                    </span>
                    <input
                      required
                      value={form.fromCode}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          fromCode: e.target.value.toUpperCase(),
                        })
                      }
                      className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 font-mono text-xs text-[#0F172A] focus:border-[#4F46E5] focus:outline-none"
                    />
                  </label>
                  <label className="block">
                    <span className="font-mono text-[10px] uppercase text-slate-600">
                      Transfer Station Code
                    </span>
                    <input
                      required
                      value={form.transferCode}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          transferCode: e.target.value.toUpperCase(),
                        })
                      }
                      className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 font-mono text-xs text-[#0F172A] focus:border-[#4F46E5] focus:outline-none"
                    />
                  </label>
                  <label className="block">
                    <span className="font-mono text-[10px] uppercase text-slate-600">
                      Scheduled Arr (IST)
                    </span>
                    <input
                      required
                      type="datetime-local"
                      value={form.leg1ArrLocal}
                      onChange={(e) =>
                        setForm({ ...form, leg1ArrLocal: e.target.value })
                      }
                      className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-2 py-1.5 font-mono text-xs text-[#0F172A] focus:border-[#4F46E5] focus:outline-none"
                    />
                  </label>
                </div>
              </div>

              {/* Leg 2 */}
              <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
                <div className="mb-3 font-mono text-[11px] font-bold uppercase tracking-wider text-[#0F172A]">
                  Leg 2 — Connecting Train
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <label className="block">
                    <span className="font-mono text-[10px] uppercase text-slate-600">
                      Train Number
                    </span>
                    <input
                      required
                      value={form.leg2TrainNumber}
                      onChange={(e) =>
                        setForm({ ...form, leg2TrainNumber: e.target.value })
                      }
                      className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 font-mono text-xs text-[#0F172A] focus:border-[#4F46E5] focus:outline-none"
                    />
                  </label>
                  <label className="block sm:col-span-2">
                    <span className="font-mono text-[10px] uppercase text-slate-600">
                      Train Name
                    </span>
                    <input
                      required
                      value={form.leg2TrainName}
                      onChange={(e) =>
                        setForm({ ...form, leg2TrainName: e.target.value })
                      }
                      className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs text-[#0F172A] focus:border-[#4F46E5] focus:outline-none"
                    />
                  </label>
                  <label className="block">
                    <span className="font-mono text-[10px] uppercase text-slate-600">
                      Destination Code
                    </span>
                    <input
                      required
                      value={form.toCode}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          toCode: e.target.value.toUpperCase(),
                        })
                      }
                      className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 font-mono text-xs text-[#0F172A] focus:border-[#4F46E5] focus:outline-none"
                    />
                  </label>
                  <label className="block">
                    <span className="font-mono text-[10px] uppercase text-slate-600">
                      Scheduled Dep (IST)
                    </span>
                    <input
                      required
                      type="datetime-local"
                      value={form.leg2DepLocal}
                      onChange={(e) =>
                        setForm({ ...form, leg2DepLocal: e.target.value })
                      }
                      className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-2 py-1.5 font-mono text-xs text-[#0F172A] focus:border-[#4F46E5] focus:outline-none"
                    />
                  </label>
                  <label className="block">
                    <span className="font-mono text-[10px] uppercase text-slate-600">
                      Scheduled Arr (IST)
                    </span>
                    <input
                      required
                      type="datetime-local"
                      value={form.leg2ArrLocal}
                      onChange={(e) =>
                        setForm({ ...form, leg2ArrLocal: e.target.value })
                      }
                      className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-2 py-1.5 font-mono text-xs text-[#0F172A] focus:border-[#4F46E5] focus:outline-none"
                    />
                  </label>
                </div>
              </div>

              {/* Buffers & Alerting */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <label className="block">
                  <span className="font-mono text-[10px] uppercase text-slate-600">
                    Transfer (min)
                  </span>
                  <input
                    required
                    type="number"
                    min={1}
                    value={form.stationTransferMin}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        stationTransferMin: Number(e.target.value),
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 font-mono text-xs text-[#0F172A]"
                  />
                </label>

                <label className="block">
                  <span className="font-mono text-[10px] uppercase text-slate-600">
                    Personal Buffer (m)
                  </span>
                  <input
                    required
                    type="number"
                    min={0}
                    value={form.personalBufferMin}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        personalBufferMin: Number(e.target.value),
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 font-mono text-xs text-[#0F172A]"
                  />
                </label>

                <label className="block">
                  <span className="font-mono text-[10px] uppercase text-slate-600">
                    Fog Severity
                  </span>
                  <select
                    value={form.fogCorridorLevel}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        fogCorridorLevel: e.target.value as
                          | "LOW"
                          | "MODERATE"
                          | "SEVERE",
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-2 py-1.5 font-mono text-xs text-[#0F172A]"
                  >
                    <option value="LOW">LOW (1.00×)</option>
                    <option value="MODERATE">MODERATE (1.12×)</option>
                    <option value="SEVERE">SEVERE (1.25×)</option>
                  </select>
                </label>

                <label className="block">
                  <span className="font-mono text-[10px] uppercase text-slate-600">
                    Initial Delay (m)
                  </span>
                  <input
                    required
                    type="number"
                    min={0}
                    value={form.initialDelayMin}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        initialDelayMin: Number(e.target.value),
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 font-mono text-xs text-[#0F172A]"
                  />
                </label>
              </div>

              <label className="block">
                <span className="font-mono text-[10px] uppercase text-slate-600">
                  SNS Alert Recipient Email
                </span>
                <input
                  required
                  type="email"
                  value={form.alertEmail}
                  onChange={(e) =>
                    setForm({ ...form, alertEmail: e.target.value })
                  }
                  className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 font-mono text-xs text-[#0F172A]"
                />
              </label>

              <div className="flex items-center justify-end gap-2 border-t border-[#E2E8F0] pt-4">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-1.5 font-mono text-xs text-slate-600 hover:border-slate-400 hover:text-[#0F172A]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#4F46E5] px-4 py-1.5 font-mono text-xs font-semibold text-white shadow-sm hover:bg-[#4338CA] disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {submitting ? "Persisting..." : "Monitor Corridor"}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
