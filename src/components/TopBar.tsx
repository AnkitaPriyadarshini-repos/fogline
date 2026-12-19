"use client";

import { Bell, Plus, Radio, RefreshCw, Search, ShieldAlert, X } from "lucide-react";
import type { BackendMode, RiskStatus } from "@/lib/types";

export type FilterOption = "ALL" | RiskStatus;

interface TopBarProps {
  mode: BackendMode;
  region: string;
  filter: FilterOption;
  onFilterChange: (filter: FilterOption) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  counts: Record<FilterOption, number>;
  alertCount: number;
  isPolling: boolean;
  onPollAll: () => void;
  onOpenAddModal: () => void;
  onOpenAlertLog: () => void;
}

const FILTER_LABELS: Array<{ key: FilterOption; label: string; dotClass: string }> = [
  { key: "ALL", label: "ALL", dotClass: "bg-slate-400" },
  { key: "SAFE", label: "SAFE", dotClass: "bg-[#059669]" },
  { key: "WATCH", label: "WATCH", dotClass: "bg-[#D97706]" },
  { key: "MISS_LIKELY", label: "MISS_LIKELY", dotClass: "bg-[#DC2626]" },
];

export function TopBar({
  mode,
  region,
  filter,
  onFilterChange,
  searchQuery,
  onSearchChange,
  counts,
  alertCount,
  isPolling,
  onPollAll,
  onOpenAddModal,
  onOpenAlertLog,
}: TopBarProps) {
  const isAwsLive = mode === "AWS LIVE";

  return (
    <header className="sticky top-0 z-30">
      {/* Midnight Rail Hero Header Bar */}
      <div className="border-b border-white/10 bg-[#0B1220] text-white">
        <div className="mx-auto max-w-[1400px] px-4 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3 py-2.5">
            {/* Brand Mark + Live Radar Pulse */}
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2.5">
                <div className="relative flex h-8 w-8 items-center justify-center rounded-lg border border-white/20 bg-white/10 font-mono text-xs font-bold tracking-wider text-white">
                  FL
                  <span className="absolute -right-1 -top-1 flex h-2.5 w-2.5">
                    <span
                      className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-75 ${
                        isAwsLive ? "bg-[#10B981]" : "bg-[#F59E0B]"
                      }`}
                    />
                    <span
                      className={`relative inline-flex h-2.5 w-2.5 rounded-full border border-[#0B1220] ${
                        isAwsLive ? "bg-[#10B981]" : "bg-[#F59E0B]"
                      }`}
                    />
                  </span>
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-base font-bold tracking-[-0.02em] text-white">
                      FOGLINE
                    </span>
                    <span className="hidden rounded border border-white/15 bg-white/5 px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-slate-300 sm:inline-block">
                      RAIL OPS INTELLIGENCE
                    </span>
                  </div>
                </div>
              </div>

              <div className="hidden h-5 w-px bg-white/15 md:block" />

              {/* Frosted Glass AWS Status Pills */}
              <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-semibold backdrop-blur ${
                    isAwsLive
                      ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-200"
                      : "border-amber-400/35 bg-amber-500/15 text-amber-200"
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full animate-pulse ${
                      isAwsLive ? "bg-emerald-400" : "bg-amber-400"
                    }`}
                  />
                  {isAwsLive
                    ? `AWS LIVE · ${region}`
                    : `SIMULATION MODE · ${region}`}
                </span>

                <span className="hidden items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 text-slate-200 backdrop-blur lg:inline-flex">
                  <Radio className="h-3 w-3 text-[#F59E0B]" />
                  EventBridge 5m
                </span>

                <span className="hidden items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 text-slate-200 backdrop-blur xl:inline-flex">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#F59E0B]" />
                  DynamoDB + Lambda + SNS
                </span>
              </div>
            </div>

            {/* Primary Actions */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isPolling}
                onClick={onPollAll}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-3 py-1.5 font-mono text-xs font-medium text-white backdrop-blur transition-all hover:border-amber-400/50 hover:bg-white/15 active:scale-[0.98] disabled:opacity-60"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 text-[#F59E0B] ${
                    isPolling ? "animate-spin" : ""
                  }`}
                />
                <span>{isPolling ? "Polling..." : "Check All via EventBridge"}</span>
              </button>

              <button
                type="button"
                onClick={onOpenAlertLog}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/10 px-2.5 py-1.5 font-mono text-xs font-medium text-white backdrop-blur transition-all hover:bg-white/15 active:scale-[0.98]"
              >
                <Bell className="h-3.5 w-3.5 text-rose-400" />
                <span className="hidden sm:inline">SNS Log</span>
                <span className="rounded bg-white/15 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-white">
                  {alertCount}
                </span>
              </button>

              <button
                type="button"
                onClick={onOpenAddModal}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#4F46E5] px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition-all hover:bg-[#4338CA] active:scale-[0.98]"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Trip
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Filter Pills + Live Search Toolbar */}
      <div className="border-b border-[#E2E8F0] bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-3 px-4 py-2 sm:px-6">
          <div className="flex flex-wrap items-center gap-2">
            <nav
              aria-label="Filter corridors by status"
              className="flex flex-wrap items-center gap-1 rounded-lg border border-[#E2E8F0] bg-[#F4F6F9] p-1"
            >
              {FILTER_LABELS.map((item) => {
                const active = filter === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => onFilterChange(item.key)}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-mono text-[11px] font-semibold transition-all ${
                      active
                        ? "bg-[#0B1220] text-white shadow-sm"
                        : "text-[#475569] hover:bg-white hover:text-[#0F172A]"
                    }`}
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${item.dotClass}`} />
                    {item.label}
                    <span
                      className={`tabular-nums ${
                        active ? "text-slate-300" : "text-slate-600"
                      }`}
                    >
                      {counts[item.key]}
                    </span>
                  </button>
                );
              })}
            </nav>

            {/* Search Bar */}
            <div className="relative min-w-[260px] flex-1 sm:w-80 sm:flex-none">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Search train #, name, or station..."
                aria-label="Search corridors by train number, name, or station code"
                className="w-full rounded-lg border border-[#E2E8F0] bg-white py-1.5 pl-8 pr-7 font-mono text-xs text-[#0F172A] placeholder:text-slate-500 focus:border-[#4F46E5] focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/15"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => onSearchChange("")}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="hidden items-center gap-1.5 font-mono text-[11px] text-[#475569] md:flex">
            <ShieldAlert className="h-3.5 w-3.5 text-[#F59E0B]" />
            <span>DEDUP RULE: SNS FIRES ON MISS_LIKELY TRANSITION OR +30M WORSENING</span>
          </div>
        </div>
      </div>
    </header>
  );
}
