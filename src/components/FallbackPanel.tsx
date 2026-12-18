"use client";

import { ArrowRight, ShieldAlert, TrainFront } from "lucide-react";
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
      <div className="mt-4 border border-[#C81E1E]/35 bg-[#C81E1E]/[0.04] p-3.5">
        <div className="flex items-center gap-2 font-mono text-xs font-semibold text-[#C81E1E]">
          <ShieldAlert className="h-4 w-4 shrink-0" />
          NO SAME-DAY FALLBACK MEETS ≥ {stationTransferMin + 15}m POST-ARRIVAL CONSTRAINT
        </div>
        <p className="mt-1 text-xs text-[#5C5C57]">
          Leg 1 projected arrival exceeds all scheduled departures from{" "}
          <span className="font-mono font-semibold text-[#111111]">
            {transferCode}
          </span>{" "}
          for this corridor window. Recommend overnight station hold or alternate terminus.
        </p>
      </div>
    );
  }

  return (
    <div className="mt-4 border border-[#C81E1E]/35 bg-[#FFFDFD] p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E2DD] pb-2.5">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1 bg-[#C81E1E] px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-white">
            FALLBACK ACTIVE
          </span>
          <span className="font-mono text-xs font-semibold text-[#111111]">
            EARLIEST VIABLE REBOOKING FROM {transferCode}
          </span>
        </div>
        <span className="font-mono text-[11px] font-semibold text-[#0F7A4A]">
          +{fallback.connectionMarginMin}m MARGIN AFTER {stationTransferMin}m TRANSFER
        </span>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-center">
        <div className="sm:col-span-5">
          <div className="flex items-center gap-2">
            <TrainFront className="h-4 w-4 text-[#111111]" />
            <span className="font-mono text-sm font-bold text-[#111111]">
              {fallback.trainNumber}
            </span>
            <span className="text-sm font-semibold text-[#111111]">
              {fallback.trainName}
            </span>
          </div>
          <div className="mt-1 flex items-center gap-2 font-mono text-[11px] text-[#5C5C57]">
            <span>{fallback.platform}</span>
            <span>·</span>
            <span>{fallback.seatClassSummary}</span>
          </div>
        </div>

        <div className="flex items-center gap-3 font-mono sm:col-span-4">
          <div>
            <div className="text-[10px] uppercase text-[#5C5C57]">
              DEP {fallback.fromCode}
            </div>
            <div className="text-sm font-bold text-[#111111] tabular-nums">
              {formatIstTime(fallback.scheduledDep)}
            </div>
          </div>
          <ArrowRight className="h-3.5 w-3.5 text-[#5C5C57]" />
          <div>
            <div className="text-[10px] uppercase text-[#5C5C57]">
              ARR {fallback.toCode}
            </div>
            <div className="text-sm font-bold text-[#111111] tabular-nums">
              {formatIstTime(fallback.scheduledArr)}
            </div>
          </div>
        </div>

        <div className="sm:col-span-3 sm:text-right">
          <span className="inline-block border border-[#0F7A4A]/35 bg-[#0F7A4A]/10 px-2 py-1 font-mono text-[11px] font-semibold text-[#0F7A4A]">
            {fallback.arrivalAfterTransferMin}m POST-ARRIVAL
          </span>
        </div>
      </div>
    </div>
  );
}
