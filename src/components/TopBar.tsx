"use client";

import { Bell, Plus, Radio } from "lucide-react";
import type { BackendMode, RiskStatus } from "@/lib/types";

export type FilterOption = "ALL" | RiskStatus;

interface TopBarProps {
  mode: BackendMode;
  region: string;
  filter: FilterOption;
  onFilterChange: (filter: FilterOption) => void;
  counts: Record<FilterOption, number>;
  alertCount: number;
  onOpenAddModal: () => void;
  onOpenAlertLog: () => void;
}

const FILTER_LABELS: Array<{ key: FilterOption; label: string }> = [
  { key: "ALL", label: "ALL" },
  { key: "SAFE", label: "SAFE" },
  { key: "WATCH", label: "WATCH" },
  { key: "MISS_LIKELY", label: "MISS_LIKELY" },
];

export function TopBar({
  mode,
  region,
  filter,
  onFilterChange,
  counts,
  alertCount,
  onOpenAddModal,
  onOpenAlertLog,
}: TopBarProps) {
  const isAwsLive = mode === "AWS LIVE";

  return (
    <header className="sticky top-0 z-30 border-b border-[#E2E2DD] bg-[#FFFFFF]/95 backdrop-blur-sm">
      <div className="mx-auto max-w-[1400px] px-4 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3 py-3">
          {/* Brand & Live AWS Infrastructure Telemetry Strip */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2.5">
              <span
                className="flex h-7 w-7 items-center justify-center border border-[#111111] bg-[#111111] text-[11px] font-bold tracking-wider text-white font-mono"
                aria-hidden="true"
              >
                FL
              </span>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-base font-bold tracking-[-0.02em] text-[#111111]">
                    FOGLINE
                  </span>
                  <span className="hidden text-[11px] font-mono uppercase tracking-wider text-[#5C5C57] sm:inline">
                    / WINTER RAIL OPS CONSOLE
                  </span>
                </div>
              </div>
            </div>

            <div className="hidden h-5 w-px bg-[#E2E2DD] md:block" />

            {/* Live Mode + EventBridge + SNS + Region Pill */}
            <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
              <span
                className={`inline-flex items-center gap-1.5 border px-2 py-0.5 font-semibold tracking-tight ${
                  isAwsLive
                    ? "border-[#0F7A4A]/40 bg-[#0F7A4A]/10 text-[#0F7A4A]"
                    : "border-[#C27803]/40 bg-[#C27803]/10 text-[#C27803]"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    isAwsLive ? "bg-[#0F7A4A]" : "bg-[#C27803]"
                  }`}
                />
                {mode}
              </span>

              <span className="inline-flex items-center gap-1 border border-[#E2E2DD] bg-[#F7F7F5] px-2 py-0.5 text-[#111111]">
                <Radio className="h-3 w-3 text-[#0F7A4A]" />
                EVENTBRIDGE: 5M POLL
              </span>

              <span className="hidden border border-[#E2E2DD] bg-[#F7F7F5] px-2 py-0.5 text-[#111111] lg:inline-flex">
                SNS: ARMED
              </span>

              <span className="hidden border border-[#E2E2DD] bg-[#F7F7F5] px-2 py-0.5 text-[#5C5C57] xl:inline-flex">
                REGION: {region}
              </span>
            </div>
          </div>

          {/* Filter Pills & Primary Actions */}
          <div className="flex flex-wrap items-center gap-2">
            <nav
              aria-label="Filter corridors by status"
              className="flex items-center border border-[#E2E2DD] bg-[#F7F7F5] p-0.5"
            >
              {FILTER_LABELS.map((item) => {
                const active = filter === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => onFilterChange(item.key)}
                    className={`px-2.5 py-1 font-mono text-[11px] font-medium transition-colors ${
                      active
                        ? "bg-[#111111] text-white"
                        : "text-[#5C5C57] hover:text-[#111111]"
                    }`}
                  >
                    {item.label}{" "}
                    <span className={active ? "text-white/75" : "text-[#5C5C57]/80"}>
                      ({counts[item.key]})
                    </span>
                  </button>
                );
              })}
            </nav>

            <button
              type="button"
              onClick={onOpenAlertLog}
              className="inline-flex items-center gap-1.5 border border-[#E2E2DD] bg-white px-2.5 py-1.5 font-mono text-xs font-medium text-[#111111] transition-colors hover:border-[#111111]"
            >
              <Bell className="h-3.5 w-3.5 text-[#C81E1E]" />
              <span className="hidden sm:inline">SNS LOG</span>
              <span className="border border-[#E2E2DD] bg-[#F7F7F5] px-1.5 py-0.2 text-[11px] tabular-nums">
                {alertCount}
              </span>
            </button>

            <button
              type="button"
              onClick={onOpenAddModal}
              className="inline-flex items-center gap-1.5 border border-[#111111] bg-[#111111] px-3 py-1.5 text-xs font-semibold tracking-wide text-white transition-colors hover:bg-[#2B2B2B]"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Trip
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}
