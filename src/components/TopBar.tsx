"use client";

import {
  Bell,
  FileCheck2,
  Layers,
  Plus,
  RefreshCw,
  Scale,
  TrainFront,
  Webhook,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { formatIstTime } from "@/lib/format";
import type { BackendMode } from "@/lib/types";

interface TopBarProps {
  mode: BackendMode;
  region: string;
  scenarioAnchoredAt: string;
  lastPolledAt: string;
  alertCount: number;
  isPolling: boolean;
  onScrollToCorridors: () => void;
  onPollAll: () => void;
  onOpenAddModal: () => void;
  onOpenAlertLog: () => void;
  onOpenArchitecture: () => void;
  onOpenWebhook: () => void;
}

function formatRelativeSync(iso: string, nowMs: number): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return "just now";
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 5) return "just now";
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  return `${Math.floor(diffMin / 60)}h ago`;
}

export function TopBar({
  mode,
  region,
  scenarioAnchoredAt,
  lastPolledAt,
  alertCount,
  isPolling,
  onScrollToCorridors,
  onPollAll,
  onOpenAddModal,
  onOpenAlertLog,
  onOpenArchitecture,
  onOpenWebhook,
}: TopBarProps) {
  const isAwsLive = mode === "AWS LIVE";
  const [nowMs, setNowMs] = useState<number>(() => Date.parse(lastPolledAt) || 0);
  const anchoredIst = formatIstTime(scenarioAnchoredAt);

  useEffect(() => {
    setNowMs(Date.now());
    const timer = window.setInterval(() => setNowMs(Date.now()), 5000);
    return () => window.clearInterval(timer);
  }, [lastPolledAt]);

  const syncedAgo = nowMs ? formatRelativeSync(lastPolledAt, nowMs) : "just now";

  return (
    <header className="sticky top-0 z-30 border-b border-white/10 bg-[#0B1220]/95 text-white backdrop-blur-md">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8">
        <div className="flex h-14 min-w-0 items-center justify-between gap-2 sm:gap-3">
          {/* Left: Brand Mark + Compact Pulsing LIVE Pill */}
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/20 bg-white/10 font-mono text-xs font-bold tracking-wider text-white">
                FL
              </span>
              <span className="text-sm font-bold tracking-[-0.02em] text-white sm:text-base">
                FOGLINE
              </span>
            </div>

            <span
              title={
                isAwsLive
                  ? `AWS Backend: ${region} (DynamoDB + EventBridge + Lambda + SNS) · Weather: Open-Meteo.com (CC BY 4.0) · Synced ${syncedAgo}`
                  : `Simulation Fallback · AWS Region: ${region} · Weather: Open-Meteo.com (CC BY 4.0) · Synced ${syncedAgo}`
              }
              className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold ${
                isAwsLive
                  ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-200"
                  : "border-amber-400/35 bg-amber-500/15 text-amber-200"
              }`}
            >
              <span className="relative flex h-2 w-2">
                <span
                  className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-75 ${
                    isAwsLive ? "bg-emerald-400" : "bg-amber-400"
                  }`}
                />
                <span
                  className={`relative inline-flex h-2 w-2 rounded-full ${
                    isAwsLive ? "bg-emerald-400" : "bg-amber-400"
                  }`}
                />
              </span>
              <span className="hidden sm:inline">Live Weather · Simulated Timetable</span>
              <span className="sm:hidden">{isAwsLive ? "AWS LIVE" : "SIM"}</span>
            </span>

            <span
              title={`Persisted scenario clock anchor (${scenarioAnchoredAt}) — remains static across reloads and polls until owner re-anchors`}
              className="hidden items-center gap-1 whitespace-nowrap rounded-full border border-indigo-400/30 bg-indigo-500/15 px-2.5 py-0.5 font-mono text-[10px] font-medium tabular-nums text-indigo-200 xl:inline-flex"
            >
              Scenario clock anchored at {anchoredIst} IST
            </span>
          </div>

          {/* Center/Right: Single-Row Sleek Navigation & Actions */}
          <div className="flex items-center gap-1.5 sm:gap-2">
            <Link
              href="/judge"
              aria-label="Open read-only judge replay"
              className="hidden items-center gap-1 whitespace-nowrap rounded-lg px-2 py-1.5 text-xs font-medium text-indigo-200 transition-colors hover:bg-white/10 hover:text-white lg:inline-flex"
            >
              <Scale className="h-3.5 w-3.5" />
              <span>Judge Replay</span>
            </Link>

            <Link
              href="/evidence"
              aria-label="Open sanitized evidence pack"
              className="hidden items-center gap-1 whitespace-nowrap rounded-lg px-2 py-1.5 text-xs font-medium text-emerald-200 transition-colors hover:bg-white/10 hover:text-white lg:inline-flex"
            >
              <FileCheck2 className="h-3.5 w-3.5" />
              <span>Evidence</span>
            </Link>

            <button
              type="button"
              onClick={onScrollToCorridors}
              aria-label="Scroll to monitored corridors"
              className="hidden items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:bg-white/10 hover:text-white md:inline-flex"
            >
              <TrainFront className="h-3.5 w-3.5 text-slate-400" />
              <span>Corridors</span>
            </button>

            <button
              type="button"
              onClick={onOpenArchitecture}
              aria-label="Open AWS architecture diagram"
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
            >
              <Layers className="h-3.5 w-3.5 text-emerald-400" />
              <span className="hidden sm:inline">Architecture</span>
            </button>

            <button
              type="button"
              onClick={onOpenWebhook}
              aria-label="Open webhook simulator"
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
            >
              <Webhook className="h-3.5 w-3.5 text-indigo-300" />
              <span className="hidden sm:inline">Webhook</span>
            </button>

            <button
              type="button"
              disabled={isPolling}
              onClick={onPollAll}
              aria-label="Sync and evaluate corridors via EventBridge"
              title="Trigger EventBridge scan across all corridors"
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition-all hover:border-amber-400/45 hover:bg-white/10 active:scale-[0.98] disabled:opacity-60"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 text-[#F59E0B] ${
                  isPolling ? "animate-spin" : ""
                }`}
              />
              <span className="hidden sm:inline">
                {isPolling ? "Syncing..." : "Sync"}
              </span>
            </button>

            <button
              type="button"
              onClick={onOpenAlertLog}
              aria-label={`Open SNS alert log (${alertCount} alerts)`}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition-all hover:bg-white/10 active:scale-[0.98]"
            >
              <Bell className="h-3.5 w-3.5 text-rose-400" />
              <span className="hidden sm:inline">Alerts</span>
              <span className="rounded-full bg-white/15 px-1.5 py-0.2 font-mono text-[10px] font-bold tabular-nums text-white">
                {alertCount}
              </span>
            </button>

            <button
              type="button"
              onClick={onOpenAddModal}
              aria-label="Add monitored two-leg railway trip"
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-[#4F46E5] px-2.5 py-1.5 text-xs font-semibold text-white shadow-sm transition-all hover:bg-[#4338CA] active:scale-[0.98] sm:px-3"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Trip</span>
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}
