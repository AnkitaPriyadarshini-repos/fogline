"use client";

import { ArrowRight, CheckCircle2, ShieldAlert, Sparkles, TrainFront } from "lucide-react";
import { formatIstTime } from "@/lib/format";
import type { SelectedFallback } from "@/lib/types";

interface FallbackPanelProps {
  fallback: SelectedFallback | null;
  transferCode: string;
  stationTransferMin: number;
}

export function FallbackPanel({
  fallback,
  transferCode,
  stationTransferMin,
}: FallbackPanelProps) {
  if (!fallback) {
    return (
      <div className="mt-4 rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-4">
        <div className="flex items-center gap-2 font-mono text-xs font-bold text-[#DC2626]">
          <ShieldAlert className="h-4 w-4 shrink-0" />
          NO SAME-DAY FALLBACK MEETS ≥ {stationTransferMin + 15}m POST-ARRIVAL CONSTRAINT
        </div>
        <p className="mt-1.5 text-xs text-slate-600">
          Leg 1 projected arrival exceeds all scheduled departures from{" "}
          <span className="font-mono font-semibold text-[#0F172A]">
            {transferCode}
          </span>{" "}
          for this corridor window. Recommend overnight station hold or alternate terminus.
        </p>
      </div>
    );
  }

  return (
    <div className="mt-3 rounded-xl border border-[#C7D2FE] bg-[#EEF2FF] p-3.5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#C7D2FE]/80 pb-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-md bg-[#4F46E5] px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-white">
            <Sparkles className="h-3 w-3" />
            RECOVERY OPTION ACTIVE
          </span>
          <span className="font-mono text-xs font-bold text-[#1E1B4B]">
            EARLIEST VIABLE REBOOKING FROM {transferCode}
          </span>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#059669]">
          <CheckCircle2 className="h-3 w-3" />
          +{fallback.connectionMarginMin}m MARGIN AFTER {stationTransferMin}m TRANSFER
        </span>
      </div>

      <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-12 sm:items-center">
        <div className="sm:col-span-5">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#4F46E5]/15 text-[#4F46E5]">
              <TrainFront className="h-4 w-4" />
            </span>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="font-mono text-sm font-bold text-[#1E1B4B]">
                  {fallback.trainNumber}
                </span>
                <span className="text-sm font-semibold text-[#0F172A]">
                  {fallback.trainName}
                </span>
              </div>
              <div className="mt-0.5 flex items-center gap-2 font-mono text-[11px] text-[#4338CA]">
                <span>{fallback.platform}</span>
                <span>·</span>
                <span>{fallback.seatClassSummary}</span>
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3 rounded-lg border border-[#C7D2FE]/70 bg-white/90 px-3 py-1.5 font-mono sm:col-span-4">
          <div>
            <div className="text-[10px] font-semibold uppercase text-slate-600">
              DEP {fallback.fromCode}
            </div>
            <div className="text-sm font-bold tabular-nums text-[#0F172A]">
              {formatIstTime(fallback.scheduledDep)}
            </div>
          </div>
          <ArrowRight className="h-3.5 w-3.5 text-[#4F46E5]" />
          <div>
            <div className="text-[10px] font-semibold uppercase text-slate-600">
              ARR {fallback.toCode}
            </div>
            <div className="text-sm font-bold tabular-nums text-[#0F172A]">
              {formatIstTime(fallback.scheduledArr)}
            </div>
          </div>
        </div>

        <div className="sm:col-span-3 sm:text-right">
          <span className="inline-block rounded-lg border border-[#4F46E5]/30 bg-white px-2.5 py-1 font-mono text-[11px] font-bold text-[#4F46E5]">
            {fallback.arrivalAfterTransferMin}m POST-ARRIVAL
          </span>
        </div>
      </div>
    </div>
  );
}
