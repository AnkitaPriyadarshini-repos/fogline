"use client";

import { Activity, AlertTriangle, BellRing, Clock } from "lucide-react";
import { formatSignedMinutes } from "@/lib/format";
import type { TripRecord } from "@/lib/types";

interface KpiStripProps {
  trips: TripRecord[];
  onOpenAlertLog: () => void;
}

export function KpiStrip({ trips, onOpenAlertLog }: KpiStripProps) {
  const totalMonitored = trips.length;
  const watchCount = trips.filter((t) => t.evaluation.status === "WATCH").length;
  const missCount = trips.filter(
    (t) => t.evaluation.status === "MISS_LIKELY"
  ).length;
  const atRiskCount = watchCount + missCount;

  const avgEffectiveBuffer =
    totalMonitored > 0
      ? Math.round(
          trips.reduce((acc, t) => acc + t.evaluation.effectiveBufferMin, 0) /
            totalMonitored
        )
      : 0;

  const totalAlertsDispatched = trips.reduce((acc, t) => acc + t.alertCount, 0);

  return (
    <section
      aria-label="Command board key metrics"
      className="grid grid-cols-1 border border-[#E2E2DD] bg-[#FFFFFF] sm:grid-cols-2 lg:grid-cols-4"
    >
      {/* KPI 1 */}
      <div className="border-b border-[#E2E2DD] p-4 sm:border-r lg:border-b-0">
        <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-wider text-[#5C5C57]">
          <span>Active Trips Monitored</span>
          <Activity className="h-3.5 w-3.5 text-[#111111]" />
        </div>
        <div className="mt-2 flex items-baseline justify-between">
          <span className="font-mono text-2xl font-bold tabular-nums text-[#111111]">
            {String(totalMonitored).padStart(2, "0")}
          </span>
          <span className="font-mono text-[11px] text-[#5C5C57]">
            NORTH & EAST CORRIDORS
          </span>
        </div>
      </div>

      {/* KPI 2 */}
      <div className="border-b border-[#E2E2DD] p-4 lg:border-b-0 lg:border-r">
        <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-wider text-[#5C5C57]">
          <span>Connections at Risk</span>
          <AlertTriangle
            className={`h-3.5 w-3.5 ${
              missCount > 0
                ? "text-[#C81E1E]"
                : watchCount > 0
                  ? "text-[#C27803]"
                  : "text-[#0F7A4A]"
            }`}
          />
        </div>
        <div className="mt-2 flex items-baseline justify-between">
          <span
            className={`font-mono text-2xl font-bold tabular-nums ${
              missCount > 0
                ? "text-[#C81E1E]"
                : watchCount > 0
                  ? "text-[#C27803]"
                  : "text-[#0F7A4A]"
            }`}
          >
            {String(atRiskCount).padStart(2, "0")}
          </span>
          <span className="font-mono text-[11px] text-[#5C5C57]">
            {missCount} MISS_LIKELY · {watchCount} WATCH
          </span>
        </div>
      </div>

      {/* KPI 3 */}
      <div className="border-b border-[#E2E2DD] p-4 sm:border-b-0 sm:border-r">
        <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-wider text-[#5C5C57]">
          <span>Avg Effective Buffer</span>
          <Clock className="h-3.5 w-3.5 text-[#111111]" />
        </div>
        <div className="mt-2 flex items-baseline justify-between">
          <span
            className={`font-mono text-2xl font-bold tabular-nums ${
              avgEffectiveBuffer < 0
                ? "text-[#C81E1E]"
                : avgEffectiveBuffer < 20
                  ? "text-[#C27803]"
                  : "text-[#0F7A4A]"
            }`}
          >
            {formatSignedMinutes(avgEffectiveBuffer)}
          </span>
          <span className="font-mono text-[11px] text-[#5C5C57]">
            POST-TRANSFER MEAN
          </span>
        </div>
      </div>

      {/* KPI 4 */}
      <button
        type="button"
        onClick={onOpenAlertLog}
        className="p-4 text-left transition-colors hover:bg-[#F7F7F5]"
      >
        <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-wider text-[#5C5C57]">
          <span>Alerts Dispatched (Deduped)</span>
          <BellRing className="h-3.5 w-3.5 text-[#C81E1E]" />
        </div>
        <div className="mt-2 flex items-baseline justify-between">
          <span className="font-mono text-2xl font-bold tabular-nums text-[#111111]">
            {String(totalAlertsDispatched).padStart(2, "0")}
          </span>
          <span className="font-mono text-[11px] underline decoration-[#E2E2DD] underline-offset-4 text-[#5C5C57]">
            VIEW SNS PAYLOADS →
          </span>
        </div>
      </button>
    </section>
  );
}
