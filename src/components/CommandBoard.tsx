"use client";

import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import {
  BellRing,
  Check,
  Cpu,
  Database,
  HelpCircle,
  Play,
  Radio,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  X,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { formatAuditTimestamp } from "@/lib/format";
import type {
  AlertDispatchRecord,
  CreateTripInput,
  ExecutionTrace,
  RiskStatus,
  StoreSnapshot,
  TripRecord,
} from "@/lib/types";
import { AddTripModal } from "./AddTripModal";
import { AlertDispatchDrawer } from "./AlertDispatchDrawer";
import { AwsArchitectureModal } from "./AwsArchitectureModal";
import { CorridorSchematic } from "./CorridorSchematic";
import { KpiStrip } from "./KpiStrip";
import { RiskBreakdown } from "./RiskBreakdown";
import { TopBar } from "./TopBar";
import { TripCard, type ViewMode } from "./TripCard";
import { WebhookModal, type WebhookPayload } from "./WebhookModal";

type FilterOption = "ALL" | RiskStatus;

const FILTER_LABELS: Array<{ key: FilterOption; label: string; dotClass: string }> = [
  { key: "ALL", label: "All", dotClass: "bg-slate-400" },
  { key: "SAFE", label: "Safe", dotClass: "bg-[#059669]" },
  { key: "WATCH", label: "Watch", dotClass: "bg-[#D97706]" },
  { key: "MISS_LIKELY", label: "Miss likely", dotClass: "bg-[#DC2626]" },
];

interface CommandBoardProps {
  initialSnapshot: StoreSnapshot;
  uiToken?: string | null;
}

interface StatusToast {
  id: string;
  kind: "INFO" | "ALERT" | "COPIED";
  title: string;
  subtitle: string;
  detail: string;
  alertEntry?: AlertDispatchRecord;
}

interface SurgeStepChip {
  step: string;
  state: "PENDING" | "RUNNING" | "DONE";
  label: string;
}

export function CommandBoard({ initialSnapshot, uiToken }: CommandBoardProps) {
  const [snapshot, setSnapshot] = useState<StoreSnapshot>(initialSnapshot);
  const [viewMode, setViewMode] = useState<ViewMode>("PASSENGER");
  const [filter, setFilter] = useState<FilterOption>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [simulatingId, setSimulatingId] = useState<string | null>(null);
  const [isPolling, setIsPolling] = useState(false);
  const [isReanchoring, setIsReanchoring] = useState(false);
  const [isReplayingSurge, setIsReplayingSurge] = useState(false);
  const [surgeChips, setSurgeChips] = useState<SurgeStepChip[]>([]);
  const [inspectedTripId, setInspectedTripId] = useState<string | null>(null);
  const [highlightedTripId, setHighlightedTripId] = useState<string | null>(
    null
  );
  const [alertLogOpen, setAlertLogOpen] = useState(false);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [archModalOpen, setArchModalOpen] = useState(false);
  const [webhookModalOpen, setWebhookModalOpen] = useState(false);
  const [demoHelpOpen, setDemoHelpOpen] = useState(false);
  const [toast, setToast] = useState<StatusToast | null>(null);
  const [lastTrace, setLastTrace] = useState<ExecutionTrace | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const tagName = target?.tagName;
      const isEditable =
        tagName === "INPUT" ||
        tagName === "TEXTAREA" ||
        tagName === "SELECT" ||
        Boolean(target?.isContentEditable);

      if (
        event.key === "/" &&
        !isEditable &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey
      ) {
        event.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }

      if (
        event.key === "Escape" &&
        document.activeElement === searchInputRef.current
      ) {
        event.preventDefault();
        setSearchQuery("");
        searchInputRef.current?.blur();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const counts = useMemo<Record<FilterOption, number>>(() => {
    return {
      ALL: snapshot.trips.length,
      SAFE: snapshot.trips.filter((t) => t.evaluation.status === "SAFE").length,
      WATCH: snapshot.trips.filter((t) => t.evaluation.status === "WATCH")
        .length,
      MISS_LIKELY: snapshot.trips.filter(
        (t) => t.evaluation.status === "MISS_LIKELY"
      ).length,
    };
  }, [snapshot.trips]);

  const filteredTrips = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return snapshot.trips.filter((trip) => {
      if (filter !== "ALL" && trip.evaluation.status !== filter) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        trip.corridorLabel,
        trip.corridorTag,
        trip.leg1.trainNumber,
        trip.leg1.trainName,
        trip.leg1.fromCode,
        trip.leg1.fromName,
        trip.leg1.toCode,
        trip.leg1.toName,
        trip.leg2.trainNumber,
        trip.leg2.trainName,
        trip.leg2.fromCode,
        trip.leg2.toCode,
        trip.leg2.toName,
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [snapshot.trips, filter, searchQuery]);

  const inspectedTrip = useMemo<TripRecord | null>(() => {
    if (!inspectedTripId) return null;
    return snapshot.trips.find((t) => t.id === inspectedTripId) ?? null;
  }, [snapshot.trips, inspectedTripId]);

  const totalAlertsDispatched = useMemo(
    () => snapshot.trips.reduce((acc, t) => acc + t.alertCount, 0),
    [snapshot.trips]
  );

  function handleSelectFromSchematic(tripId: string) {
    setFilter("ALL");
    setSearchQuery("");
    setHighlightedTripId(tripId);
    window.requestAnimationFrame(() => {
      const el = document.getElementById(`trip-${tripId}`);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
    window.setTimeout(() => {
      setHighlightedTripId((curr) => (curr === tripId ? null : curr));
    }, 2000);
  }

  function handleScrollToCorridors() {
    setFilter("ALL");
    setSearchQuery("");
    const el = document.getElementById("corridor-schematic");
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function buildActionHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (uiToken) {
      headers["X-Fogline-Ui-Token"] = uiToken;
    }
    return headers;
  }

  async function handleSimulate(
    tripId: string,
    options: { deltaMin?: number; reset?: boolean }
  ) {
    setSimulatingId(tripId);
    setErrorBanner(null);
    const targetTrip = snapshot.trips.find((t) => t.id === tripId);

    try {
      const response = await fetch("/api/simulate", {
        method: "POST",
        headers: buildActionHeaders(),
        body: JSON.stringify({ tripId, ...options }),
      });

      if (!response.ok) {
        const errPayload = (await response.json().catch(() => ({}))) as {
          error?: string;
          rateLimited?: boolean;
          capReached?: boolean;
          resetAt?: string;
          snapshot?: StoreSnapshot;
          executionTrace?: ExecutionTrace;
          alertEntry?: AlertDispatchRecord | null;
        };
        if (errPayload.snapshot) setSnapshot(errPayload.snapshot);
        if (errPayload.executionTrace) setLastTrace(errPayload.executionTrace);
        if (response.status === 429 || errPayload.rateLimited || errPayload.capReached) {
          const msg =
            errPayload.error ||
            "Demo alert cap reached. Alerts resume shortly.";
          setToast({
            id: `cap-${Date.now()}`,
            kind: "ALERT",
            title: "DEMO ALERT CAP REACHED",
            subtitle: msg,
            detail:
              "Global 10/hr SNS cap or 8/min burst limit active; risk math & dashboard state still updated.",
            alertEntry: errPayload.alertEntry ?? undefined,
          });
          throw new Error(msg);
        }
        throw new Error(errPayload.error || `Simulation failed (${response.status})`);
      }

      const data = (await response.json()) as {
        snapshot: StoreSnapshot;
        trip: TripRecord;
        alertEntry: AlertDispatchRecord | null;
        executionTrace?: ExecutionTrace;
      };

      setSnapshot(data.snapshot);
      if (data.executionTrace) {
        setLastTrace(data.executionTrace);
      }
      if (data.alertEntry) {
        const isCapReached =
          data.alertEntry.reason.includes("CAP_EXCEEDED") ||
          data.alertEntry.reason.includes("hourly SNS publish cap");
        const msgIdNote = data.alertEntry.snsMessageId
          ? ` · MessageId ${data.alertEntry.snsMessageId}`
          : "";
        setToast({
          id: data.alertEntry.id,
          kind: "ALERT",
          title: isCapReached
            ? "DEMO PUBLISH CAP REACHED (10/HR)"
            : data.alertEntry.suppressed
              ? "SNS DEDUPLICATED — cooldown active"
              : `${data.alertEntry.transport} SENT${msgIdNote}`,
          subtitle: `${data.alertEntry.corridorLabel} · ${data.alertEntry.recipientEmail}`,
          detail: isCapReached
            ? "Global demo publish cap (10 SNS alerts/hr) reached to protect subscriber inbox; risk state & fallback still updated."
            : data.alertEntry.reason,
          alertEntry: data.alertEntry,
        });
      } else if (targetTrip) {
        setToast({
          id: `sim-ok-${Date.now()}`,
          kind: "INFO",
          title: options.reset
            ? "BASELINE DELAY RESTORED"
            : `SIMULATED +${options.deltaMin ?? 0}M FOG DELAY`,
          subtitle: `${data.trip.corridorLabel} → ${data.trip.evaluation.status}`,
          detail: `Net margin ${data.trip.evaluation.netMarginMin}m${
            data.executionTrace
              ? ` · Lambda ${data.executionTrace.lambda.durationMs}ms · Event ${data.executionTrace.eventId}`
              : ""
          }`,
        });
      }
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Failed to run delay simulation"
      );
    } finally {
      setSimulatingId(null);
    }
  }

  async function handlePollAll() {
    setIsPolling(true);
    setErrorBanner(null);
    try {
      const response = await fetch("/api/poll", {
        method: "POST",
        headers: buildActionHeaders(),
        body: "{}",
      });
      if (!response.ok) {
        const errPayload = (await response.json().catch(() => ({}))) as {
          error?: string;
          rateLimited?: boolean;
        };
        if (response.status === 429 || errPayload.rateLimited) {
          const msg =
            errPayload.error ||
            "Demo alert cap reached. Alerts resume shortly.";
          setToast({
            id: `poll-cap-${Date.now()}`,
            kind: "ALERT",
            title: "DEMO ALERT CAP REACHED",
            subtitle: msg,
            detail: "8/min UI action limit reached to prevent burst polling.",
          });
          throw new Error(msg);
        }
        throw new Error(errPayload.error || `EventBridge poll failed (${response.status})`);
      }
      const data = (await response.json()) as {
        snapshot: StoreSnapshot;
        polledCount: number;
        suppressedCount: number;
        executionTrace?: ExecutionTrace;
      };
      setSnapshot(data.snapshot);
      if (data.executionTrace) {
        setLastTrace(data.executionTrace);
      }
      setToast({
        id: `eb-poll-${Date.now()}`,
        kind: "INFO",
        title: "EVENTBRIDGE SCAN COMPLETE",
        subtitle: `Synced ${data.polledCount} corridors via risk-evaluator`,
        detail:
          data.suppressedCount > 0
            ? `${data.suppressedCount} duplicate SNS alert(s) suppressed`
            : "All monitored corridors evaluated",
      });
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "EventBridge poll failed"
      );
    } finally {
      setIsPolling(false);
    }
  }

  async function handleCreateTrip(input: CreateTripInput) {
    setErrorBanner(null);
    const response = await fetch("/api/trips", {
      method: "POST",
      headers: buildActionHeaders(),
      body: JSON.stringify(input),
    });

    const data = (await response.json()) as {
      error?: string;
      snapshot?: StoreSnapshot;
      alertEntry?: AlertDispatchRecord | null;
      executionTrace?: ExecutionTrace;
    };

    if (!response.ok || !data.snapshot) {
      throw new Error(data.error || "Failed to add corridor");
    }

    setSnapshot(data.snapshot);
    if (data.executionTrace) {
      setLastTrace(data.executionTrace);
    }
    if (data.alertEntry) {
      setToast({
        id: data.alertEntry.id,
        kind: "ALERT",
        title: data.alertEntry.suppressed
          ? "SNS ALERT DEDUPLICATED"
          : `${data.alertEntry.transport} DISPATCHED`,
        subtitle: `${data.alertEntry.corridorLabel} · ${data.alertEntry.recipientEmail}`,
        detail: data.alertEntry.reason,
        alertEntry: data.alertEntry,
      });
    }
  }

  async function handleWebhookIngest(
    rawBody: string,
    payload: WebhookPayload,
    signatureHeader?: string
  ) {
    setErrorBanner(null);
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (signatureHeader) {
      headers["X-Fogline-Signature"] = signatureHeader;
    }

    const response = await fetch("/api/webhook", {
      method: "POST",
      headers,
      body: rawBody,
    });

    const data = (await response.json()) as {
      error?: string;
      source?: string;
      trip?: TripRecord;
      snapshot?: StoreSnapshot;
      alertEntry?: AlertDispatchRecord | null;
      executionTrace?: ExecutionTrace;
    };

    if (!response.ok || !data.snapshot || !data.trip) {
      throw new Error(
        data.error
          ? `HTTP ${response.status}: ${data.error}`
          : `Webhook rejected (HTTP ${response.status})`
      );
    }

    setSnapshot(data.snapshot);
    if (data.executionTrace) {
      setLastTrace(data.executionTrace);
    }
    if (data.alertEntry) {
      const isCapReached =
        data.alertEntry.reason.includes("CAP_EXCEEDED") ||
        data.alertEntry.reason.includes("hourly SNS publish cap");
      setToast({
        id: data.alertEntry.id,
        kind: "ALERT",
        title: isCapReached
          ? "DEMO PUBLISH CAP REACHED (10/HR)"
          : data.alertEntry.suppressed
            ? `${data.source ?? "WEBHOOK"} · SNS DEDUPLICATED`
            : `${data.source ?? "WEBHOOK"} → ${data.alertEntry.transport} DISPATCHED`,
        subtitle: `${data.alertEntry.corridorLabel} · ${data.alertEntry.recipientEmail}`,
        detail: isCapReached
          ? "Global demo publish cap (10 SNS alerts/hr) reached; risk evaluation still persisted."
          : data.alertEntry.reason,
        alertEntry: data.alertEntry,
      });
    } else {
      setToast({
        id: `wh-${Date.now()}`,
        kind: "INFO",
        title: `${data.source ?? payload.source} TELEMETRY INGESTED`,
        subtitle: `${data.trip.corridorLabel} → ${data.trip.evaluation.status}`,
        detail: `Train ${payload.trainNo} @ ${payload.stationCode}: +${payload.delayMin}m delay (${payload.visibilityMeters}m vis)`,
      });
    }
  }

  async function handleReplayFogSurge() {
    setIsReplayingSurge(true);
    setErrorBanner(null);
    setSurgeChips([
      { step: "T+0m", state: "RUNNING", label: "IMD 120m (+25m)" },
      { step: "T+15m", state: "PENDING", label: "NTES 65m (+55m)" },
      { step: "T+30m", state: "PENDING", label: "EventBridge Dedup" },
    ]);

    try {
      // Ensure baseline +5m before replaying cascade
      await fetch("/api/simulate", {
        method: "POST",
        headers: buildActionHeaders(),
        body: JSON.stringify({
          tripId: "trip-bbs-hwh-ndls",
          reset: true,
        }),
      });

      // Step 1: T+0m Scenario +20m delta (+25m total) -> WATCH
      const r1 = await fetch("/api/simulate", {
        method: "POST",
        headers: buildActionHeaders(),
        body: JSON.stringify({
          tripId: "trip-bbs-hwh-ndls",
          deltaMin: 20,
        }),
      });
      const d1 = (await r1.json()) as {
        snapshot?: StoreSnapshot;
        trip?: TripRecord;
        executionTrace?: ExecutionTrace;
        error?: string;
      };
      if (!r1.ok || !d1.snapshot || !d1.trip) {
        throw new Error(d1.error || "Surge T+0m failed");
      }
      setSnapshot(d1.snapshot);
      if (d1.executionTrace) setLastTrace(d1.executionTrace);
      setSurgeChips([
        {
          step: "T+0m",
          state: "DONE",
          label: `Sim → ${d1.trip.evaluation.status} (+${d1.trip.currentDelayMin}m)`,
        },
        { step: "T+15m", state: "RUNNING", label: "Surge +30m (+55m total)" },
        { step: "T+30m", state: "PENDING", label: "EventBridge Dedup" },
      ]);

      await new Promise((r) => setTimeout(r, 650));

      // Step 2: T+15m Scenario +30m delta (+55m total) -> MISS_LIKELY + Fallback 12273 + SNS alert
      const r2 = await fetch("/api/simulate", {
        method: "POST",
        headers: buildActionHeaders(),
        body: JSON.stringify({
          tripId: "trip-bbs-hwh-ndls",
          deltaMin: 30,
        }),
      });
      const d2 = (await r2.json()) as {
        snapshot?: StoreSnapshot;
        trip?: TripRecord;
        alertEntry?: AlertDispatchRecord | null;
        executionTrace?: ExecutionTrace;
        error?: string;
      };
      if (!r2.ok || !d2.snapshot || !d2.trip) {
        throw new Error(d2.error || "Surge T+15m failed");
      }
      setSnapshot(d2.snapshot);
      if (d2.executionTrace) setLastTrace(d2.executionTrace);
      const alertsAfterStep2 = d2.trip.alertCount;
      setSurgeChips([
        {
          step: "T+0m",
          state: "DONE",
          label: `IMD → ${d1.trip.evaluation.status} (+25m)`,
        },
        {
          step: "T+15m",
          state: "DONE",
          label: `${d2.trip.evaluation.status} · ALT ${d2.trip.evaluation.selectedFallback?.trainNumber ?? "NONE"} · SNS (${alertsAfterStep2})`,
        },
        { step: "T+30m", state: "RUNNING", label: "EventBridge Poll" },
      ]);

      await new Promise((r) => setTimeout(r, 650));

      // Step 3: T+30m EventBridge Poll -> Duplicate SNS suppressed
      const r3 = await fetch("/api/poll", {
        method: "POST",
        headers: buildActionHeaders(),
        body: "{}",
      });
      const d3 = (await r3.json()) as {
        snapshot?: StoreSnapshot;
        suppressedCount?: number;
        executionTrace?: ExecutionTrace;
        error?: string;
      };
      if (!r3.ok || !d3.snapshot) {
        throw new Error(d3.error || "Surge T+30m poll failed");
      }
      setSnapshot(d3.snapshot);
      if (d3.executionTrace) {
        setLastTrace({
          ...d3.executionTrace,
          sns: d2.executionTrace?.sns.messageId
            ? {
                ...d3.executionTrace.sns,
                messageId: d2.executionTrace.sns.messageId,
              }
            : d3.executionTrace.sns,
        });
      }
      const bbsFinal = d3.snapshot.trips.find(
        (t) => t.id === "trip-bbs-hwh-ndls"
      );
      setSurgeChips([
        {
          step: "T+0m",
          state: "DONE",
          label: `IMD → ${d1.trip.evaluation.status} (+25m)`,
        },
        {
          step: "T+15m",
          state: "DONE",
          label: `${d2.trip.evaluation.status} · ALT ${d2.trip.evaluation.selectedFallback?.trainNumber ?? "NONE"} · SNS (${alertsAfterStep2})`,
        },
        {
          step: "T+30m",
          state: "DONE",
          label: `DEDUP SUPPRESSED (alerts=${bbsFinal?.alertCount ?? alertsAfterStep2})`,
        },
      ]);

      setToast({
        id: `surge-${Date.now()}`,
        kind: "ALERT",
        title: "FOG SURGE CASCADE COMPLETE",
        subtitle: `BBS → HWH → NDLS transitioned SAFE → WATCH → MISS_LIKELY`,
        detail: `Fallback ${d2.trip.evaluation.selectedFallback?.trainNumber ?? "12273"} activated; T+30m poll suppressed duplicate SNS (${d3.suppressedCount ?? 0} deduped).`,
        alertEntry: d2.alertEntry ?? undefined,
      });
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Fog surge replay failed"
      );
    } finally {
      setIsReplayingSurge(false);
    }
  }

  async function handleResetBbs() {
    setSurgeChips([]);
    await handleSimulate("trip-bbs-hwh-ndls", { reset: true });
  }

  async function handleReanchorClock() {
    setIsReanchoring(true);
    setErrorBanner(null);
    try {
      const response = await fetch("/api/reanchor", {
        method: "POST",
        headers: buildActionHeaders(),
        body: "{}",
      });
      const data = (await response.json().catch(() => ({}))) as {
        snapshot?: StoreSnapshot;
        scenarioAnchoredAt?: string;
        error?: string;
      };
      if (!response.ok || !data.snapshot) {
        throw new Error(data.error || `Re-anchor failed (${response.status})`);
      }
      setSnapshot(data.snapshot);
      setToast({
        id: `reanchor-${Date.now()}`,
        kind: "INFO",
        title: "SCENARIO CLOCK RE-ANCHORED",
        subtitle: `Anchored at ${data.scenarioAnchoredAt}`,
        detail: "Static scenario timetable anchor updated server-side.",
      });
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Failed to re-anchor scenario clock"
      );
    } finally {
      setIsReanchoring(false);
    }
  }

  return (
    <MotionConfig reducedMotion="user">
    <div className="min-h-screen overflow-x-hidden fog-atmosphere-bg">
      <TopBar
        mode={snapshot.mode}
        region={snapshot.region}
        scenarioAnchoredAt={snapshot.scenarioAnchoredAt}
        lastPolledAt={snapshot.lastPolledAt}
        alertCount={totalAlertsDispatched}
        isPolling={isPolling}
        onScrollToCorridors={handleScrollToCorridors}
        onPollAll={handlePollAll}
        onOpenAddModal={() => setAddModalOpen(true)}
        onOpenAlertLog={() => setAlertLogOpen(true)}
        onOpenArchitecture={() => setArchModalOpen(true)}
        onOpenWebhook={() => setWebhookModalOpen(true)}
      />

      <main className="mx-auto max-w-[1440px] px-4 py-5 sm:px-6 lg:px-8">
        {/* Clean Page Header + Passenger / AWS Ops Segmented Toggle */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold tracking-[-0.02em] text-[#0F172A] sm:text-2xl">
              Winter Fog Connection Monitor
            </h1>
            <p className="mt-0.5 text-xs text-slate-600">
              {viewMode === "PASSENGER"
                ? "Who is this for: Rail passengers on separate tickets (broken journeys) connecting at fog-prone junctions—where a missed connection means losing your second booking."
                : "Live AWS EventBridge, Lambda, DynamoDB, and deduplicated SNS telemetry for separate-ticket broken journeys."}
            </p>
          </div>

          {/* Demo Controls Help Tooltip + Segmented Passenger | AWS Ops Toggle */}
          <div className="relative flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setDemoHelpOpen((prev) => !prev)}
              aria-expanded={demoHelpOpen}
              title="Demo controls: global 10/hr SNS alert cap and rotating UI token abuse friction"
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-white px-2.5 py-1.5 font-mono text-[11px] font-semibold text-slate-700 shadow-sm transition-colors hover:border-slate-300 hover:text-[#0F172A]"
            >
              <HelpCircle className="h-3.5 w-3.5 text-[#4F46E5]" />
              <span>Demo controls</span>
            </button>

            {demoHelpOpen && (
              <div
                role="dialog"
                aria-label="Demo controls and limits"
                className="absolute left-0 top-11 z-40 w-[calc(100vw-2rem)] max-w-xs rounded-xl border border-[#C7D2FE] bg-white p-3.5 text-xs text-slate-700 shadow-xl sm:left-auto sm:right-0 sm:w-80"
              >
                <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-1.5">
                  <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#0F172A]">
                    Demo Controls &amp; Limits
                  </span>
                  <button
                    type="button"
                    onClick={() => setDemoHelpOpen(false)}
                    className="rounded p-0.5 text-slate-400 hover:text-slate-700"
                    aria-label="Close demo controls help"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                <ul className="mt-2 space-y-1.5 text-[11px] leading-relaxed">
                  <li>
                    <strong>Global SNS cap (10/hr):</strong> Sandbox emails are capped at 10 dispatches/hour across all visitors via DynamoDB (<code className="font-mono">429</code> + <code className="font-mono">Retry-After</code> when reached).
                  </li>
                  <li>
                    <strong>Rotating UI token (abuse friction):</strong> Dashboard triggers attach a short-lived SSR <code className="font-mono">X-Fogline-Ui-Token</code> + 8/min burst limit as abuse friction, not authentication. External webhook ingestion requires <code className="font-mono">X-Fogline-Signature</code> HMAC-SHA256.
                  </li>
                </ul>
              </div>
            )}

            <div
              role="group"
              aria-label="Console view mode"
              className="inline-flex rounded-xl border border-[#E2E8F0] bg-white p-1 shadow-sm"
            >
              <button
                type="button"
                onClick={() => setViewMode("PASSENGER")}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                  viewMode === "PASSENGER"
                    ? "bg-[#0B1220] text-white shadow-sm"
                    : "text-slate-600 hover:text-[#0F172A]"
                }`}
              >
                Passenger
              </button>
              <button
                type="button"
                onClick={() => setViewMode("OPS")}
                className={`rounded-lg px-3 py-1.5 font-mono text-xs font-semibold transition-all ${
                  viewMode === "OPS"
                    ? "bg-[#4F46E5] text-white shadow-sm"
                    : "text-slate-600 hover:text-[#0F172A]"
                }`}
              >
                AWS Ops
              </button>
            </div>
          </div>
        </div>

        {/* Ops-Only Engineering Telemetry Ribbon + Replay Fog Surge Cascade */}
        {viewMode === "OPS" && (
          <div className="mb-4 space-y-2 rounded-xl border border-[#C7D2FE] bg-[#EEF2FF]/70 px-3.5 py-2.5 font-mono text-[11px] text-[#1E1B4B]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded bg-[#0B1220] px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                  {snapshot.mode} · {snapshot.region}
                </span>
                <span>
                  Backend: Live AWS (DynamoDB + EventBridge + Lambda + SNS) | LIVE Weather: Open-Meteo.com (CC BY 4.0) | SCENARIO: Replayable fog delays
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="hidden items-center gap-1 text-[#4338CA] xl:inline-flex">
                  <ShieldAlert className="h-3.5 w-3.5 text-[#F59E0B]" />
                  DEDUP: MISS_LIKELY OR +30M
                </span>

                <button
                  type="button"
                  disabled={isReplayingSurge}
                  onClick={handleReplayFogSurge}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1220] px-2.5 py-1 text-[11px] font-bold text-white shadow-sm transition-all hover:bg-slate-800 active:scale-95 disabled:opacity-60"
                >
                  <Play className="h-3 w-3 text-[#F59E0B]" />
                  {isReplayingSurge ? "Replaying Surge..." : "Replay Fog Surge"}
                </button>

                <button
                  type="button"
                  disabled={isReplayingSurge || simulatingId === "trip-bbs-hwh-ndls"}
                  onClick={handleResetBbs}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#C7D2FE] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#1E1B4B] hover:border-[#4F46E5] hover:text-[#4F46E5] active:scale-95 disabled:opacity-50"
                >
                  <RotateCcw className="h-3 w-3" />
                  Reset BBS
                </button>

                <button
                  type="button"
                  disabled={isReanchoring}
                  onClick={handleReanchorClock}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#C7D2FE] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#1E1B4B] hover:border-[#4F46E5] hover:text-[#4F46E5] active:scale-95 disabled:opacity-50"
                >
                  {isReanchoring ? "Re-anchoring..." : "Re-anchor scenario to now"}
                </button>
              </div>
            </div>

            {surgeChips.length > 0 && (
              <div
                aria-live="polite"
                className="flex flex-wrap items-center gap-2 border-t border-[#C7D2FE]/70 pt-2"
              >
                <span className="text-[10px] font-bold uppercase text-[#4338CA]">
                  CASCADE:
                </span>
                {surgeChips.map((chip) => (
                  <span
                    key={chip.step}
                    className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-bold ${
                      chip.state === "DONE"
                        ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                        : chip.state === "RUNNING"
                          ? "border-amber-300 bg-amber-50 text-amber-800 animate-pulse"
                          : "border-slate-200 bg-white text-slate-500"
                    }`}
                  >
                    <span>{chip.step}:</span>
                    <span>{chip.label}</span>
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {errorBanner && (
          <div
            role="status"
            aria-live="polite"
            className="mb-4 flex items-center justify-between gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 font-mono text-xs text-[#DC2626]"
          >
            <span>{errorBanner}</span>
            <button
              type="button"
              onClick={() => setErrorBanner(null)}
              className="rounded p-1 hover:bg-[#FEE2E2]"
              aria-label="Dismiss error"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* LIVE (now) vs SCENARIO (placed on timetable) Legend */}
        <div className="mb-3 flex flex-wrap items-center gap-3 rounded-xl border border-[#E2E8F0] bg-white px-3.5 py-2 font-mono text-[11px] text-slate-700 shadow-sm">
          <span className="font-bold uppercase tracking-wider text-[#0F172A]">
            Signal Legend:
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#059669]" />
            <span>
              <strong>LIVE (now)</strong> = real-time Open-Meteo junction visibility/RH
            </span>
          </span>
          <span className="text-slate-300">|</span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#4F46E5]" />
            <span>
              <strong>SCENARIO (placed on timetable)</strong> = simulated fog delay anchored at the corridor&apos;s scheduled HH:MM IST arrival (not live train status)
            </span>
          </span>
        </div>

        {/* Hero Metric Strip */}
        <KpiStrip
          trips={snapshot.trips}
          onOpenAlertLog={() => setAlertLogOpen(true)}
        />

        {/* Real Pipeline Execution Trace Panel (appears immediately on trigger) */}
        {lastTrace && (
          <div
            aria-live="polite"
            className="mt-3 rounded-xl border border-[#E2E8F0] bg-white px-3.5 py-2.5 font-mono text-[11px] shadow-sm"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded bg-[#0B1220] px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                  EXECUTION TRACE · {lastTrace.operation}
                </span>
                <span className="tabular-nums text-slate-700">
                  EVENT ID: <strong className="text-[#0F172A]">{lastTrace.eventId}</strong>
                </span>
                {lastTrace.corridorLabel && (
                  <span className="text-slate-500">· {lastTrace.corridorLabel}</span>
                )}
                {lastTrace.webhookAuth && (
                  <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                    Auth: {lastTrace.webhookAuth}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setLastTrace(null)}
                aria-label="Dismiss execution trace"
                className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
              <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/80 px-2.5 py-1.5">
                <Database className="h-3.5 w-3.5 shrink-0 text-[#059669]" />
                <div className="min-w-0 truncate tabular-nums text-[10px]">
                  <div className="font-bold text-[#0F172A]">
                    DynamoDB {lastTrace.dynamoDb.status}: {lastTrace.dynamoDb.tableName}
                  </div>
                  <div className="text-slate-600">
                    {formatAuditTimestamp(lastTrace.dynamoDb.timestamp)} IST
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/80 px-2.5 py-1.5">
                <Cpu className="h-3.5 w-3.5 shrink-0 text-[#4F46E5]" />
                <div className="min-w-0 truncate tabular-nums text-[10px]">
                  <div className="font-bold text-[#0F172A]">
                    Lambda: {lastTrace.lambda.durationMs}ms{" "}
                    {lastTrace.lambda.invoked
                      ? `(HTTP ${lastTrace.lambda.statusCode ?? 200})`
                      : "(local eval)"}
                  </div>
                  <div className="truncate text-slate-600">
                    {lastTrace.lambda.functionName}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/80 px-2.5 py-1.5">
                <BellRing
                  className={`h-3.5 w-3.5 shrink-0 ${
                    lastTrace.sns.status === "SENT"
                      ? "text-[#DC2626]"
                      : lastTrace.sns.status === "DEDUPLICATED"
                        ? "text-[#D97706]"
                        : "text-slate-400"
                  }`}
                />
                <div className="min-w-0 truncate tabular-nums text-[10px]">
                  <div className="font-bold text-[#0F172A]">
                    SNS:{" "}
                    {lastTrace.sns.dedupeMethod?.includes("CAP_EXCEEDED") ||
                    lastTrace.sns.deduplicationReason?.includes("CAP_EXCEEDED")
                      ? "DEMO PUBLISH CAP REACHED (10/HR)"
                      : lastTrace.sns.dedupeMethod
                        ? lastTrace.sns.dedupeMethod
                        : lastTrace.sns.status === "DEDUPLICATED"
                          ? "DEDUPLICATED — cooldown active"
                          : lastTrace.sns.status}
                  </div>
                  <div className="truncate text-slate-600">
                    {lastTrace.sns.messageId
                      ? `MessageId: ${lastTrace.sns.messageId}`
                      : lastTrace.sns.deduplicationReason ??
                        lastTrace.dynamoDb.dedupeLockStatus ??
                        "No SNS triggered"}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Interactive Live Fog Corridor Schematic Strip */}
        <div className="mt-4">
          <CorridorSchematic
            trips={snapshot.trips}
            activeTripId={highlightedTripId}
            onSelectTrip={handleSelectFromSchematic}
          />
        </div>

        {/* Clean Workspace Filter + Search Toolbar */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5">
          <nav
            aria-label="Filter corridors by status"
            className="flex flex-wrap items-center gap-1 rounded-xl border border-[#E2E8F0] bg-white p-1 shadow-sm"
          >
            {FILTER_LABELS.map((item) => {
              const active = filter === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setFilter(item.key)}
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1 font-mono text-[11px] font-semibold transition-all ${
                    active
                      ? "bg-[#0B1220] text-white shadow-sm"
                      : "text-slate-600 hover:bg-slate-50 hover:text-[#0F172A]"
                  }`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${item.dotClass}`} />
                  {item.label}
                  <span
                    className={`tabular-nums ${
                      active ? "text-slate-300" : "text-slate-500"
                    }`}
                  >
                    {counts[item.key]}
                  </span>
                </button>
              );
            })}
          </nav>

          <div className="relative min-w-[240px] flex-1 sm:w-80 sm:flex-none">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search train #, name, or station..."
              aria-label="Search corridors by train number, name, or station code"
              className="w-full rounded-xl border border-[#E2E8F0] bg-white py-2 pl-8 pr-10 font-mono text-xs text-[#0F172A] shadow-sm placeholder:text-slate-500 focus:border-[#4F46E5] focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/15"
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : (
              <kbd
                title="Press / to search"
                className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-500"
              >
                /
              </kbd>
            )}
          </div>
        </div>

        {/* Connection Cards List */}
        <section
          aria-label="Monitored connecting train corridors"
          aria-live="polite"
          className="mt-4 space-y-4"
        >
          {filteredTrips.length === 0 ? (
            <div className="rounded-2xl border border-[#E2E8F0] bg-white p-8 text-center shadow-sm">
              <div className="font-mono text-sm font-bold text-[#0F172A]">
                No matching railway corridors
              </div>
              <p className="mt-1 font-mono text-xs text-slate-600">
                {searchQuery
                  ? `No trains or stations matched "${searchQuery}" under ${filter}.`
                  : `No corridors currently in ${filter} state.`}
              </p>
              <button
                type="button"
                onClick={() => {
                  setFilter("ALL");
                  setSearchQuery("");
                }}
                className="mt-3 rounded-lg bg-[#0B1220] px-3.5 py-1.5 font-mono text-xs font-semibold text-white hover:bg-slate-800"
              >
                Reset Filters
              </button>
            </div>
          ) : (
            filteredTrips.map((trip) => (
              <TripCard
                key={trip.id}
                trip={trip}
                viewMode={viewMode}
                isSimulating={simulatingId === trip.id}
                isHighlighted={highlightedTripId === trip.id}
                onSimulate={handleSimulate}
                onInspect={(t) => setInspectedTripId(t.id)}
                onShare={(summary) =>
                  setToast({
                    id: `share-${Date.now()}`,
                    kind: "COPIED",
                    title: "STATUS COPIED TO CLIPBOARD",
                    subtitle: trip.corridorLabel,
                    detail: summary,
                  })
                }
              />
            ))
          )}
        </section>

        {/* Footer with AWS Ops Pipeline (Ops view) & Open-Meteo CC BY 4.0 Attribution (All views) */}
        <footer className="mt-8 space-y-2 rounded-xl border border-[#E2E8F0] bg-white/90 px-4 py-3 font-mono text-[11px] text-slate-600 shadow-sm">
          {viewMode === "OPS" && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
              <span>
                PIPELINE: AMPLIFY NEXT.JS → API ROUTES → DYNAMODB (FoglineTrips) ←
                EVENTBRIDGE (rate 5m) → LAMBDA (risk-evaluator) → SNS (fogline-alerts)
              </span>
              <span className="font-semibold text-[#0F172A]">
                WINTER HACKS 2026 · REGION {snapshot.region}
              </span>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-600">
            <span>
              Weather visibility data by{" "}
              <a
                href="https://open-meteo.com/"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-[#0F172A] underline underline-offset-2"
              >
                Open-Meteo.com
              </a>{" "}
              (CC BY 4.0 — non-commercial hackathon use; production requires a
              commercial plan or IMD/METAR feed).
            </span>
            <span className="font-medium text-slate-700">
              Timetables approximate (confirm on NTES/IRCTC) · Global SNS cap: 10
              alerts/hr ·{" "}
              <Link
                href="/judge"
                className="font-semibold text-[#4F46E5] underline underline-offset-2"
              >
                Read-only Replay (/judge)
              </Link>{" "}
              ·{" "}
              <Link
                href="/evidence"
                className="font-semibold text-[#059669] underline underline-offset-2"
              >
                Evidence (/evidence)
              </Link>
            </span>
          </div>
        </footer>
      </main>

      {/* Live Toast Notification */}
      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast.id}
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            transition={{ duration: 0.2 }}
            className={`fixed bottom-5 right-5 z-40 w-[calc(100vw-2.5rem)] max-w-md rounded-xl border bg-[#FFFFFF] p-4 shadow-2xl ${
              toast.alertEntry
                ? toast.alertEntry.suppressed
                  ? "border-[#FDE68A]"
                  : "border-[#FECACA]"
                : toast.kind === "COPIED"
                  ? "border-emerald-200"
                  : "border-[#C7D2FE]"
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 font-mono text-xs font-bold">
                {toast.alertEntry ? (
                  toast.alertEntry.suppressed ? (
                    <>
                      <ShieldCheck className="h-4 w-4 text-[#D97706]" />
                      <span className="text-[#D97706]">{toast.title}</span>
                    </>
                  ) : (
                    <>
                      <BellRing className="h-4 w-4 text-[#DC2626]" />
                      <span className="text-[#DC2626]">{toast.title}</span>
                    </>
                  )
                ) : toast.kind === "COPIED" ? (
                  <>
                    <Check className="h-4 w-4 text-[#059669]" />
                    <span className="text-[#059669]">{toast.title}</span>
                  </>
                ) : (
                  <>
                    <Radio className="h-4 w-4 text-[#4F46E5]" />
                    <span className="text-[#4F46E5]">{toast.title}</span>
                  </>
                )}
              </div>
              <button
                type="button"
                onClick={() => setToast(null)}
                className="text-slate-400 hover:text-slate-700"
                aria-label="Dismiss notification"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="mt-1.5 font-mono text-xs font-semibold text-[#0F172A]">
              {toast.subtitle}
            </div>
            <p className="mt-1 font-mono text-[11px] text-slate-600">
              {toast.detail}
            </p>
            {toast.alertEntry && (
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 font-mono text-[10px]">
                <span className="truncate text-slate-600 tabular-nums">
                  {toast.alertEntry.snsMessageId
                    ? `SNS MessageId: ${toast.alertEntry.snsMessageId}`
                    : `KEY: ${toast.alertEntry.deduplicationKey}`}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setAlertLogOpen(true);
                    setToast(null);
                  }}
                  className="font-bold text-[#4F46E5] underline underline-offset-4"
                >
                  VIEW SNS →
                </button>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Formula & Event Audit Slide-over */}
      <RiskBreakdown
        trip={inspectedTrip}
        onClose={() => setInspectedTripId(null)}
      />

      {/* SNS Alert Dispatch Log Drawer */}
      <AlertDispatchDrawer
        open={alertLogOpen}
        alerts={snapshot.alertLog}
        onClose={() => setAlertLogOpen(false)}
      />

      {/* Add Trip Modal */}
      <AddTripModal
        open={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        onCreate={handleCreateTrip}
      />

      {/* Live AWS Architecture Modal */}
      <AwsArchitectureModal
        open={archModalOpen}
        mode={snapshot.mode}
        region={snapshot.region}
        serviceHealth={snapshot.serviceHealth}
        isPolling={isPolling}
        onPollAll={handlePollAll}
        onClose={() => setArchModalOpen(false)}
      />

      {/* Live NTES / RailYatri Webhook Simulator Modal */}
      <WebhookModal
        open={webhookModalOpen}
        onClose={() => setWebhookModalOpen(false)}
        onSubmitWebhook={handleWebhookIngest}
      />
    </div>
    </MotionConfig>
  );
}
