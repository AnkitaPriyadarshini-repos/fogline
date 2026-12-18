"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Plus, X } from "lucide-react";
import { useState } from "react";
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
  leg2TrainNumber: "12003",
  leg2TrainName: "Lucknow Swarna Shatabdi",
  toCode: "NDLS",
  toName: "New Delhi",
  leg2DepLocal: "2026-12-20T03:35",
  leg2ArrLocal: "2026-12-20T09:40",
  leg2Platform: "PF-01",
  stationTransferMin: 20,
  personalBufferMin: 15,
  initialDelayMin: 15,
  fogCorridorLevel: "SEVERE" as "LOW" | "MODERATE" | "SEVERE",
  alertEmail: "ops-dispatch@fogline.in",
};

function toIstIso(localDateTime: string): string {
  if (localDateTime.includes("+") || localDateTime.endsWith("Z")) {
    return localDateTime;
  }
  return `${localDateTime}:00+05:30`;
}

export function AddTripModal({ open, onClose, onCreate }: AddTripModalProps) {
  const [form, setForm] = useState(DEFAULT_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#111111]/40 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-label="Monitor new connecting train corridor"
        >
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.16 }}
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto border border-[#E2E2DD] bg-[#FFFFFF] shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#E2E2DD] px-5 py-4">
              <div>
                <div className="font-mono text-[11px] uppercase tracking-wider text-[#5C5C57]">
                  POST /API/TRIPS · PERSIST TO CORRIDOR MONITOR
                </div>
                <h2 className="mt-0.5 text-base font-bold text-[#111111]">
                  Add Connecting Train Corridor
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="border border-[#E2E2DD] p-1.5 text-[#5C5C57] hover:border-[#111111] hover:text-[#111111]"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-5 p-5 text-xs">
              {error && (
                <div className="border border-[#C81E1E] bg-[#C81E1E]/10 px-3 py-2 font-mono text-xs text-[#C81E1E]">
                  {error}
                </div>
              )}

              {/* Leg 1 */}
              <div className="border border-[#E2E2DD] bg-[#F7F7F5] p-3.5">
                <div className="mb-3 font-mono text-[11px] font-bold uppercase tracking-wider text-[#111111]">
                  Leg 1 — Incoming Train
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <label className="block">
                    <span className="font-mono text-[10px] uppercase text-[#5C5C57]">
                      Train Number
                    </span>
                    <input
                      required
                      value={form.leg1TrainNumber}
                      onChange={(e) =>
                        setForm({ ...form, leg1TrainNumber: e.target.value })
                      }
                      className="mt-1 w-full border border-[#E2E2DD] bg-white px-2.5 py-1.5 font-mono text-xs text-[#111111]"
                    />
                  </label>
                  <label className="block sm:col-span-2">
                    <span className="font-mono text-[10px] uppercase text-[#5C5C57]">
                      Train Name
                    </span>
                    <input
                      required
                      value={form.leg1TrainName}
                      onChange={(e) =>
                        setForm({ ...form, leg1TrainName: e.target.value })
                      }
                      className="mt-1 w-full border border-[#E2E2DD] bg-white px-2.5 py-1.5 text-xs text-[#111111]"
                    />
                  </label>
                  <label className="block">
                    <span className="font-mono text-[10px] uppercase text-[#5C5C57]">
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
                      className="mt-1 w-full border border-[#E2E2DD] bg-white px-2.5 py-1.5 font-mono text-xs text-[#111111]"
                    />
                  </label>
                  <label className="block">
                    <span className="font-mono text-[10px] uppercase text-[#5C5C57]">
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
                      className="mt-1 w-full border border-[#E2E2DD] bg-white px-2.5 py-1.5 font-mono text-xs text-[#111111]"
                    />
                  </label>
                  <label className="block">
                    <span className="font-mono text-[10px] uppercase text-[#5C5C57]">
                      Scheduled Arr (IST)
                    </span>
                    <input
                      required
                      type="datetime-local"
                      value={form.leg1ArrLocal}
                      onChange={(e) =>
                        setForm({ ...form, leg1ArrLocal: e.target.value })
                      }
                      className="mt-1 w-full border border-[#E2E2DD] bg-white px-2 py-1.5 font-mono text-xs text-[#111111]"
                    />
                  </label>
                </div>
              </div>

              {/* Leg 2 */}
              <div className="border border-[#E2E2DD] bg-[#F7F7F5] p-3.5">
                <div className="mb-3 font-mono text-[11px] font-bold uppercase tracking-wider text-[#111111]">
                  Leg 2 — Connecting Train
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <label className="block">
                    <span className="font-mono text-[10px] uppercase text-[#5C5C57]">
                      Train Number
                    </span>
                    <input
                      required
                      value={form.leg2TrainNumber}
                      onChange={(e) =>
                        setForm({ ...form, leg2TrainNumber: e.target.value })
                      }
                      className="mt-1 w-full border border-[#E2E2DD] bg-white px-2.5 py-1.5 font-mono text-xs text-[#111111]"
                    />
                  </label>
                  <label className="block sm:col-span-2">
                    <span className="font-mono text-[10px] uppercase text-[#5C5C57]">
                      Train Name
                    </span>
                    <input
                      required
                      value={form.leg2TrainName}
                      onChange={(e) =>
                        setForm({ ...form, leg2TrainName: e.target.value })
                      }
                      className="mt-1 w-full border border-[#E2E2DD] bg-white px-2.5 py-1.5 text-xs text-[#111111]"
                    />
                  </label>
                  <label className="block">
                    <span className="font-mono text-[10px] uppercase text-[#5C5C57]">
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
                      className="mt-1 w-full border border-[#E2E2DD] bg-white px-2.5 py-1.5 font-mono text-xs text-[#111111]"
                    />
                  </label>
                  <label className="block">
                    <span className="font-mono text-[10px] uppercase text-[#5C5C57]">
                      Scheduled Dep (IST)
                    </span>
                    <input
                      required
                      type="datetime-local"
                      value={form.leg2DepLocal}
                      onChange={(e) =>
                        setForm({ ...form, leg2DepLocal: e.target.value })
                      }
                      className="mt-1 w-full border border-[#E2E2DD] bg-white px-2 py-1.5 font-mono text-xs text-[#111111]"
                    />
                  </label>
                  <label className="block">
                    <span className="font-mono text-[10px] uppercase text-[#5C5C57]">
                      Scheduled Arr (IST)
                    </span>
                    <input
                      required
                      type="datetime-local"
                      value={form.leg2ArrLocal}
                      onChange={(e) =>
                        setForm({ ...form, leg2ArrLocal: e.target.value })
                      }
                      className="mt-1 w-full border border-[#E2E2DD] bg-white px-2 py-1.5 font-mono text-xs text-[#111111]"
                    />
                  </label>
                </div>
              </div>

              {/* Buffers & Alerting */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                <label className="block">
                  <span className="font-mono text-[10px] uppercase text-[#5C5C57]">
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
                    className="mt-1 w-full border border-[#E2E2DD] bg-white px-2.5 py-1.5 font-mono text-xs text-[#111111]"
                  />
                </label>

                <label className="block">
                  <span className="font-mono text-[10px] uppercase text-[#5C5C57]">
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
                    className="mt-1 w-full border border-[#E2E2DD] bg-white px-2.5 py-1.5 font-mono text-xs text-[#111111]"
                  />
                </label>

                <label className="block">
                  <span className="font-mono text-[10px] uppercase text-[#5C5C57]">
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
                    className="mt-1 w-full border border-[#E2E2DD] bg-white px-2 py-1.5 font-mono text-xs text-[#111111]"
                  >
                    <option value="LOW">LOW (1.00×)</option>
                    <option value="MODERATE">MODERATE (1.12×)</option>
                    <option value="SEVERE">SEVERE (1.25×)</option>
                  </select>
                </label>

                <label className="block">
                  <span className="font-mono text-[10px] uppercase text-[#5C5C57]">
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
                    className="mt-1 w-full border border-[#E2E2DD] bg-white px-2.5 py-1.5 font-mono text-xs text-[#111111]"
                  />
                </label>
              </div>

              <label className="block">
                <span className="font-mono text-[10px] uppercase text-[#5C5C57]">
                  SNS Alert Recipient Email
                </span>
                <input
                  required
                  type="email"
                  value={form.alertEmail}
                  onChange={(e) =>
                    setForm({ ...form, alertEmail: e.target.value })
                  }
                  className="mt-1 w-full border border-[#E2E2DD] bg-white px-2.5 py-1.5 font-mono text-xs text-[#111111]"
                />
              </label>

              <div className="flex items-center justify-end gap-2 border-t border-[#E2E2DD] pt-4">
                <button
                  type="button"
                  onClick={onClose}
                  className="border border-[#E2E2DD] bg-white px-3.5 py-1.5 font-mono text-xs text-[#5C5C57] hover:border-[#111111] hover:text-[#111111]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 border border-[#111111] bg-[#111111] px-4 py-1.5 font-mono text-xs font-semibold text-white hover:bg-[#2B2B2B] disabled:opacity-50"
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
