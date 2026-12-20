"use client";

import {
  ArrowLeft,
  BellRing,
  Calculator,
  CheckCircle2,
  CloudFog,
  Eye,
  FileCheck2,
  Info,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  TrainFront,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import {
  formatIstDateTime,
  formatIstTime,
  formatSignedMinutes,
  STATUS_STYLES,
} from "@/lib/format";
import {
  computeJudgeReplayEvaluation,
  pickJudgeReplayTrip,
  pickLatestRealAlert,
} from "@/lib/judge-replay";
import type { StoreSnapshot } from "@/lib/types";

interface JudgeReplayViewProps {
  initialSnapshot: StoreSnapshot;
}

export function JudgeReplayView({ initialSnapshot }: JudgeReplayViewProps) {
  const [snapshot, setSnapshot] = useState<StoreSnapshot>(initialSnapshot);
  const trip = useMemo(() => pickJudgeReplayTrip(snapshot), [snapshot]);
  const [replayDelayMin, setReplayDelayMin] = useState<number>(
    trip.baselineDelayMin
  );
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);

  const replay = useMemo(
    () => computeJudgeReplayEvaluation(trip, replayDelayMin),
    [trip, replayDelayMin]
  );

  const latestRealAlert = useMemo(
    () => pickLatestRealAlert(snapshot.alertLog, trip.id),
    [snapshot.alertLog, trip.id]
  );

  const style = STATUS_STYLES[replay.evaluation.status];

  async function handleReadOnlyRefresh() {
    setIsRefreshing(true);
    setRefreshError(null);
    try {
      const response = await fetch("/api/trips", {
        method: "GET",
        cache: "no-store",
      });
      if (!response.ok) {
        throw new Error(`Read-only refresh failed (${response.status})`);
      }
      const nextSnapshot = (await response.json()) as StoreSnapshot;
      setSnapshot(nextSnapshot);
    } catch {
      setRefreshError("Could not refresh read-only snapshot right now.");
    } finally {
      setIsRefreshing(false);
    }
  }

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#F4F6F9] text-[#0F172A]">
      {/* Header Bar */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#0B1220]/95 text-white backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-2 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <Link
              href="/"
              className="flex items-center gap-2 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/20 bg-white/10 font-mono text-xs font-bold tracking-wider">
                FL
              </span>
              <span className="text-sm font-bold tracking-[-0.02em] sm:text-base">
                FOGLINE
              </span>
            </Link>

            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-500/20 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-amber-200">
              REPLAY: no alerts are sent from this page
            </span>
          </div>

          <nav
            aria-label="Judge navigation"
            className="flex shrink-0 items-center gap-2"
          >
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/10 px-2.5 py-1.5 text-xs font-medium text-white transition hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Live Dashboard</span>
              <span className="sm:hidden">Dashboard</span>
            </Link>
            <Link
              href="/evidence"
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/10 px-2.5 py-1.5 text-xs font-medium text-white transition hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
            >
              <FileCheck2 className="h-3.5 w-3.5" />
              <span>Evidence</span>
            </Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-5 px-4 py-6 sm:px-6">
        {/* Intro Strip */}
        <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#4F46E5]">
                Read-Only 90-Second Judge Replay · {trip.corridorLabel}
              </p>
              <h1 className="mt-1 text-xl font-bold tracking-tight text-[#0F172A] sm:text-2xl">
                Deterministic Margin Math Without Consuming Rate Limits or SNS Quota
              </h1>
              <p className="mt-1.5 text-sm text-slate-600">
                Scrub or click the presets below to step{" "}
                <span className="font-mono font-semibold text-[#0F172A]">
                  {trip.leg1.trainNumber} → {trip.leg2.trainNumber}
                </span>{" "}
                through <strong>SAFE → WATCH → MISS_LIKELY</strong> purely
                client-side via <code className="font-mono text-xs">risk-engine.ts</code>. Need
                live DynamoDB/Lambda/SNS triggers?{" "}
                <Link
                  href="/"
                  className="font-semibold text-[#4F46E5] underline underline-offset-2 hover:text-indigo-700"
                >
                  Open the rate-limited main dashboard
                </Link>
                .
              </p>
            </div>

            <button
              type="button"
              onClick={handleReadOnlyRefresh}
              disabled={isRefreshing}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-slate-50 px-3 py-1.5 font-mono text-xs font-semibold text-[#0F172A] transition hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]/40 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin" : ""}`}
              />
              Refresh Log (GET)
            </button>
          </div>

          {refreshError && (
            <p
              role="status"
              aria-live="polite"
              className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 font-mono text-xs text-amber-800"
            >
              {refreshError}
            </p>
          )}
        </section>

        {/* (a) Live Now + (b) Scenario Context */}
        <section className="grid gap-4 md:grid-cols-2">
          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4 shadow-sm">
            <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-600">
              <Eye className="h-3.5 w-3.5 text-[#059669]" />
              (a) Live Now · Open-Meteo Weather
            </div>
            <div className="mt-2.5">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-xs font-semibold ${
                  replay.liveWeatherAvailable
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                    : "border-slate-200 bg-slate-100 text-slate-700"
                }`}
              >
                {replay.liveWeatherLabel}
              </span>
            </div>
            <p className="mt-2 text-xs text-slate-600">
              {replay.liveWeatherAvailable && trip.liveWeather
                ? `Observed at ${trip.liveWeather.stationName}: ${trip.liveWeather.weatherSummary} (${trip.liveWeather.observedAt}).`
                : "Open-Meteo live weather unavailable right now; shown cleanly in neutral style without fabricated readings."}
            </p>
          </div>

          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4 shadow-sm">
            <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-600">
              <CloudFog className="h-3.5 w-3.5 text-[#4F46E5]" />
              (b) Scenario Context · Approximate Timetable
            </div>
            <p className="mt-2.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 font-mono text-xs font-semibold text-indigo-900">
              {replay.scenarioContextLabel}
            </p>
            <div className="mt-2 flex flex-wrap gap-2 font-mono text-[11px] text-slate-600">
              <span className="rounded bg-slate-100 px-2 py-0.5">
                Journey type: separate tickets
              </span>
              <span className="rounded bg-slate-100 px-2 py-0.5">
                Timetable: {trip.timetableBasis ?? "approximate"}
              </span>
            </div>
          </div>
        </section>

        {/* (c) Margin Math + (d) Interactive Replay */}
        <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                (c) Margin Math &amp; (d) Interactive Replay
              </p>
              <h2 className="mt-0.5 text-lg font-bold text-[#0F172A]">
                {trip.leg1.trainNumber} {trip.leg1.trainName} ({trip.leg1.fromCode} →{" "}
                {trip.leg1.toCode}) → {trip.leg2.trainNumber} {trip.leg2.trainName} (
                {trip.leg2.fromCode} → {trip.leg2.toCode})
              </h2>
            </div>

            <div className="flex items-center gap-2.5">
              <span className="font-mono text-xs font-bold tabular-nums text-slate-700">
                Risk {replay.evaluation.riskScore.toFixed(2)}
              </span>
              <span
                role="status"
                aria-live="polite"
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-xs font-bold uppercase ${style.badgeBg} ${style.badgeText} ${style.badgeBorder}`}
              >
                {style.label}
              </span>
            </div>
          </div>

          {/* Interactive Controls */}
          <div className="mt-4 flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="judge-delay-slider"
                className="font-mono text-xs font-semibold text-[#0F172A]"
              >
                Simulated Leg 1 Fog Delay:{" "}
                <span className="text-[#4F46E5] tabular-nums">
                  +{replayDelayMin}m
                </span>{" "}
                (Projected Arr {trip.leg1.toCode}:{" "}
                <span className="tabular-nums">{replay.projectedArrivalIst} IST</span>)
              </label>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setReplayDelayMin((d) => d + 15)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-mono text-xs font-semibold text-[#0F172A] shadow-sm transition hover:border-slate-500 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]/40"
                >
                  +15m
                </button>
                <button
                  type="button"
                  onClick={() => setReplayDelayMin((d) => d + 45)}
                  className="rounded-lg border border-amber-300 bg-[#FFFBEB] px-2.5 py-1 font-mono text-xs font-semibold text-[#D97706] shadow-sm transition hover:bg-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]/40"
                >
                  +45m
                </button>
                <button
                  type="button"
                  onClick={() => setReplayDelayMin(trip.baselineDelayMin)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-mono text-xs font-medium text-slate-700 transition hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]/40"
                >
                  <RotateCcw className="h-3 w-3" />
                  Reset (+{trip.baselineDelayMin}m)
                </button>
              </div>
            </div>

            <input
              id="judge-delay-slider"
              type="range"
              min={0}
              max={120}
              step={5}
              value={replayDelayMin}
              onChange={(e) => setReplayDelayMin(Number(e.target.value))}
              aria-label="Simulated Leg 1 fog delay in minutes"
              className="h-2 w-full cursor-pointer accent-[#4F46E5]"
            />

            <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-slate-600">
              <span>Quick walkthrough: Start (+5m SAFE) → click +15m (+20m WATCH) → click +45m (+65m MISS_LIKELY)</span>
              <span className="tabular-nums">0m — 120m</span>
            </div>
          </div>

          {/* Line-by-Line Margin Math */}
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="font-mono text-[10px] font-semibold uppercase text-slate-500">
                1. Scheduled Gap
              </div>
              <div className="mt-1 font-mono text-lg font-bold tabular-nums text-[#0F172A]">
                {replay.evaluation.scheduledGapMin}m
              </div>
              <div className="font-mono text-[10px] text-slate-500">
                {formatIstTime(trip.leg1.scheduledArr)} →{" "}
                {formatIstTime(trip.leg2.scheduledDep)} IST
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="font-mono text-[10px] font-semibold uppercase text-slate-500">
                2. − Replay Delay
              </div>
              <div className="mt-1 font-mono text-lg font-bold tabular-nums text-[#DC2626]">
                −{replay.evaluation.currentDelayMin}m
              </div>
              <div className="font-mono text-[10px] text-slate-500">
                Arrives {replay.projectedArrivalIst} IST
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="font-mono text-[10px] font-semibold uppercase text-slate-500">
                3. − Transfer Allowance
              </div>
              <div className="mt-1 font-mono text-lg font-bold tabular-nums text-[#0F172A]">
                −{trip.stationTransferMin}m
              </div>
              <div className="font-mono text-[10px] text-slate-500">
                Effective: {replay.evaluation.effectiveBufferMin}m
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="font-mono text-[10px] font-semibold uppercase text-slate-500">
                4. − Personal Buffer
              </div>
              <div className="mt-1 font-mono text-lg font-bold tabular-nums text-[#0F172A]">
                −{replay.evaluation.personalBufferMin}m
              </div>
              <div className="font-mono text-[10px] text-slate-500">
                Rule: SAFE ≥ 20m, WATCH 0–19m
              </div>
            </div>

            <div
              className={`rounded-xl border p-3 ${style.softSurface}`}
            >
              <div className="flex items-center gap-1 font-mono text-[10px] font-semibold uppercase text-slate-700">
                <Calculator className="h-3 w-3" />
                5. Net Margin
              </div>
              <div
                className={`mt-1 font-mono text-lg font-bold tabular-nums ${style.badgeText}`}
              >
                {formatSignedMinutes(replay.evaluation.netMarginMin)}
              </div>
              <div className={`font-mono text-[10px] font-bold ${style.badgeText}`}>
                Status: {style.label.toUpperCase()}
              </div>
            </div>
          </div>
        </section>

        {/* (e) Fallback Selection */}
        <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#4F46E5]">
            <TrainFront className="h-4 w-4" />
            (e) Earliest Viable Fallback Selection (selectEarliestFallbackTrain)
          </div>

          {replay.evaluation.status === "MISS_LIKELY" ? (
            replay.evaluation.selectedFallback ? (
              <div className="mt-3 rounded-xl border border-indigo-200 bg-[#EEF2FF] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-mono text-sm font-bold text-[#0F172A]">
                      {replay.evaluation.selectedFallback.trainNumber}{" "}
                      {replay.evaluation.selectedFallback.trainName}
                    </div>
                    <div className="mt-0.5 font-mono text-xs text-slate-700">
                      Dep {replay.evaluation.selectedFallback.fromCode}{" "}
                      {formatIstTime(
                        replay.evaluation.selectedFallback.scheduledDep
                      )}{" "}
                      IST · {replay.evaluation.selectedFallback.platform} ·{" "}
                      {replay.evaluation.selectedFallback.timetableLabel ??
                        "approximate timetable"}
                    </div>
                  </div>
                  <span className="rounded-full border border-emerald-300 bg-[#ECFDF5] px-3 py-1 font-mono text-xs font-bold tabular-nums text-[#059669]">
                    +{replay.evaluation.selectedFallback.connectionMarginMin}m net
                    transfer margin
                  </span>
                </div>
              </div>
            ) : (
              <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 font-mono text-xs text-amber-900">
                No candidate fallback meets the minimum station transfer + 15m post-arrival requirement at +{replayDelayMin}m delay.
              </p>
            )
          ) : (
            <p className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-700">
              Fallback picker activates automatically when status reaches{" "}
              <strong>MISS_LIKELY</strong> (netMarginMin &lt; 0). Scrub delay or click{" "}
              <strong>+15m</strong> then <strong>+45m</strong> above to inspect the selected recovery train.
            </p>
          )}
        </section>

        {/* (f) Latest Real Alert + (g) Dedupe Explainer */}
        <section className="grid gap-4 md:grid-cols-2">
          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-sm">
            <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-600">
              <BellRing className="h-3.5 w-3.5 text-[#DC2626]" />
              (f) Latest Real SNS Alert from GET /api/trips
            </div>

            {latestRealAlert ? (
              <div className="mt-3 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-800">
                    <CheckCircle2 className="h-3 w-3" />
                    AWS SNS SENT
                  </span>
                  <span className="font-mono text-[11px] text-slate-600 tabular-nums">
                    {formatIstDateTime(latestRealAlert.dispatchedAt)} IST
                  </span>
                </div>
                <p className="font-mono text-xs font-bold text-[#0F172A]">
                  {latestRealAlert.subject}
                </p>
                <p className="font-mono text-[11px] text-slate-700">
                  SNS MessageId:{" "}
                  <span className="font-semibold text-[#0F172A]">
                    {latestRealAlert.snsMessageId}
                  </span>
                </p>
                <pre className="whitespace-pre-wrap rounded-lg border border-slate-200 bg-white p-2.5 font-mono text-[11px] text-slate-700">
                  {latestRealAlert.bodyPreview}
                </pre>
              </div>
            ) : (
              <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-4 font-mono text-xs text-slate-600">
                No alert recorded yet
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-sm">
            <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-600">
              <ShieldCheck className="h-3.5 w-3.5 text-[#059669]" />
              (g) Why You Won&apos;t Get Spammed
            </div>
            <ul className="mt-3 space-y-2.5 text-sm text-slate-700">
              <li className="flex items-start gap-2">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#4F46E5]" />
                <span>
                  <strong>Per-journey-cycle DynamoDB lock:</strong> Alert keys and
                  DynamoDB lock IDs include the IST departure date (
                  <code className="font-mono text-xs">
                    dedupe#{trip.id}#{replay.cycleId}#bucket-...
                  </code>
                  ). Repeated 5-minute EventBridge polls inside the same cycle are
                  atomically suppressed via{" "}
                  <code className="font-mono text-xs">
                    ConditionalCheckFailedException
                  </code>
                  .
                </span>
              </li>
              <li className="flex items-start gap-2">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#4F46E5]" />
                <span>
                  <strong>+30m escalation &amp; arrival cutoff:</strong> Follow-up
                  alerts fire only if delay worsens by{" "}
                  <code className="font-mono text-xs">&gt;= 30m</code> before Leg 1
                  arrives; once Leg 1 arrives, connection alerts stop cleanly.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#4F46E5]" />
                <span>
                  <strong>10/hour global SNS publish cap:</strong> An atomic{" "}
                  <code className="font-mono text-xs">sns-cap#YYYY-MM-DDTHH</code>{" "}
                  DynamoDB counter bounds total demo emails even under heavy judging traffic.
                </span>
              </li>
            </ul>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#E2E8F0] bg-white/80 py-4">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2 px-4 font-mono text-[11px] text-slate-600 sm:px-6">
          <span>
            Weather visibility data by{" "}
            <a
              href="https://open-meteo.com/"
              target="_blank"
              rel="noreferrer"
              className="underline hover:text-[#0F172A]"
            >
              Open-Meteo.com
            </a>{" "}
            (CC BY 4.0)
          </span>
          <span>
            Timetables approximate — replayable scenario controls over AWS backend.
          </span>
        </div>
      </footer>
    </div>
  );
}
