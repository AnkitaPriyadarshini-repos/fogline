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

  const bufferAccent =
    avgEffectiveBuffer < 0
      ? "border-l-[#DC2626] text-[#DC2626]"
      : avgEffectiveBuffer < 20
        ? "border-l-[#D97706] text-[#D97706]"
        : "border-l-[#059669] text-[#059669]";

  const riskAccent =
    missCount > 0
      ? "border-l-[#DC2626] text-[#DC2626]"
      : watchCount > 0
        ? "border-l-[#D97706] text-[#D97706]"
        : "border-l-[#059669] text-[#059669]";

  return (
    <section
      aria-label="Command board key metrics"
      className="grid grid-cols-2 gap-3.5 lg:grid-cols-4"
    >
      {/* KPI 1 */}
      <div className="rounded-xl border border-[#E2E8F0] border-l-4 border-l-[#0B1220] bg-[#FFFFFF] p-4 shadow-[0_1px_3px_rgba(15,23,42,0.06)] transition-all hover:shadow-[0_4px_12px_rgba(15,23,42,0.07)]">
        <div className="flex items-center justify-between font-mono text-[11px] font-medium uppercase tracking-wider text-[#475569]">
          <span>Active Trips</span>
          <Activity className="h-4 w-4 text-[#0B1220]" />
        </div>
        <div className="mt-2.5 flex items-baseline justify-between gap-2">
          <span className="font-mono text-2xl font-bold tabular-nums text-[#0F172A]">
            {String(totalMonitored).padStart(2, "0")}
          </span>
          <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#475569]">
            LIVE MONITORED
          </span>
        </div>
      </div>

      {/* KPI 2 */}
      <div
        className={`rounded-xl border border-[#E2E8F0] border-l-4 bg-[#FFFFFF] p-4 shadow-[0_1px_3px_rgba(15,23,42,0.06)] transition-all hover:shadow-[0_4px_12px_rgba(15,23,42,0.07)] ${riskAccent}`}
      >
        <div className="flex items-center justify-between font-mono text-[11px] font-medium uppercase tracking-wider text-[#475569]">
          <span>At Risk</span>
          <AlertTriangle className="h-4 w-4" />
        </div>
        <div className="mt-2.5 flex flex-wrap items-baseline justify-between gap-2">
          <span className="font-mono text-2xl font-bold tabular-nums">
            {String(atRiskCount).padStart(2, "0")}
          </span>
          <span className="font-mono text-[11px] text-[#475569]">
            <span className="font-semibold text-[#DC2626]">{missCount} MISS</span>
            {" · "}
            <span className="font-semibold text-[#D97706]">{watchCount} WATCH</span>
          </span>
        </div>
      </div>

      {/* KPI 3 */}
      <div
        className={`rounded-xl border border-[#E2E8F0] border-l-4 bg-[#FFFFFF] p-4 shadow-[0_1px_3px_rgba(15,23,42,0.06)] transition-all hover:shadow-[0_4px_12px_rgba(15,23,42,0.07)] ${bufferAccent}`}
      >
        <div className="flex items-center justify-between font-mono text-[11px] font-medium uppercase tracking-wider text-[#475569]">
          <span>Avg Eff. Buffer</span>
          <Clock className="h-4 w-4" />
        </div>
        <div className="mt-2.5 flex items-baseline justify-between gap-2">
          <span className="font-mono text-2xl font-bold tabular-nums">
            {formatSignedMinutes(avgEffectiveBuffer)}
          </span>
          <span className="font-mono text-[10px] text-[#475569]">
            POST-TRANSFER
          </span>
        </div>
      </div>

      {/* KPI 4 */}
      <button
        type="button"
        onClick={onOpenAlertLog}
        className="rounded-xl border border-[#E2E8F0] border-l-4 border-l-[#4F46E5] bg-[#FFFFFF] p-4 text-left shadow-[0_1px_3px_rgba(15,23,42,0.06)] transition-all hover:-translate-y-0.5 hover:border-[#C7D2FE] hover:shadow-[0_8px_20px_-6px_rgba(79,70,229,0.18)]"
      >
        <div className="flex items-center justify-between font-mono text-[11px] font-medium uppercase tracking-wider text-[#475569]">
          <span>Alerts Dispatched</span>
          <BellRing className="h-4 w-4 text-[#4F46E5]" />
        </div>
        <div className="mt-2.5 flex items-baseline justify-between gap-2">
          <span className="font-mono text-2xl font-bold tabular-nums text-[#0F172A]">
            {String(totalAlertsDispatched).padStart(2, "0")}
          </span>
          <span className="rounded bg-[#EEF2FF] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#4F46E5]">
            VIEW SNS →
          </span>
        </div>
      </button>
    </section>
  );
}
