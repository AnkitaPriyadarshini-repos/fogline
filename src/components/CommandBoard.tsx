"use client";

import { AnimatePresence, motion } from "framer-motion";
import {
  BellRing,
  Check,
  Radio,
  Search,
  ShieldAlert,
  ShieldCheck,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";
import type {
  AlertDispatchRecord,
  CreateTripInput,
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
  { key: "ALL", label: "ALL", dotClass: "bg-slate-400" },
  { key: "SAFE", label: "SAFE", dotClass: "bg-[#059669]" },
  { key: "WATCH", label: "WATCH", dotClass: "bg-[#D97706]" },
  { key: "MISS_LIKELY", label: "MISS_LIKELY", dotClass: "bg-[#DC2626]" },
];

interface CommandBoardProps {
  initialSnapshot: StoreSnapshot;
}

interface StatusToast {
  id: string;
  kind: "INFO" | "ALERT" | "COPIED";
  title: string;
  subtitle: string;
  detail: string;
  alertEntry?: AlertDispatchRecord;
}

export function CommandBoard({ initialSnapshot }: CommandBoardProps) {
  const [snapshot, setSnapshot] = useState<StoreSnapshot>(initialSnapshot);
  const [viewMode, setViewMode] = useState<ViewMode>("PASSENGER");
  const [filter, setFilter] = useState<FilterOption>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [simulatingId, setSimulatingId] = useState<string | null>(null);
  const [isPolling, setIsPolling] = useState(false);
  const [inspectedTripId, setInspectedTripId] = useState<string | null>(null);
  const [highlightedTripId, setHighlightedTripId] = useState<string | null>(
    null
  );
  const [alertLogOpen, setAlertLogOpen] = useState(false);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [archModalOpen, setArchModalOpen] = useState(false);
  const [webhookModalOpen, setWebhookModalOpen] = useState(false);
  const [toast, setToast] = useState<StatusToast | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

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
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tripId, ...options }),
      });

      if (!response.ok) {
        throw new Error(`Simulation failed (${response.status})`);
      }

      const data = (await response.json()) as {
        snapshot: StoreSnapshot;
        trip: TripRecord;
        alertEntry: AlertDispatchRecord | null;
      };

      setSnapshot(data.snapshot);
      if (data.alertEntry) {
        setToast({
          id: data.alertEntry.id,
          kind: "ALERT",
          title: data.alertEntry.suppressed
            ? "SNS ALERT DEDUPLICATED (SUPPRESSED)"
            : `${data.alertEntry.transport} DISPATCHED`,
          subtitle: `${data.alertEntry.corridorLabel} · ${data.alertEntry.recipientEmail}`,
          detail: data.alertEntry.reason,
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
          detail: `Net margin ${data.trip.evaluation.netMarginMin}m`,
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
      const response = await fetch("/api/poll", { method: "POST" });
      if (!response.ok) {
        throw new Error(`EventBridge poll failed (${response.status})`);
      }
      const data = (await response.json()) as {
        snapshot: StoreSnapshot;
        polledCount: number;
        suppressedCount: number;
      };
      setSnapshot(data.snapshot);
      setToast({
        id: `eb-poll-${Date.now()}`,
        kind: "INFO",
        title: "EVENTBRIDGE SCAN COMPLETE",
        subtitle: `Synced ${data.polledCount} corridors via risk-evaluator`,
        detail:
          data.suppressedCount > 0
            ? `${data.suppressedCount} duplicate SNS alert(s) suppressed`
            : "All monitored corridors verified",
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
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });

    const data = (await response.json()) as {
      error?: string;
      snapshot?: StoreSnapshot;
      alertEntry?: AlertDispatchRecord | null;
    };

    if (!response.ok || !data.snapshot) {
      throw new Error(data.error || "Failed to add corridor");
    }

    setSnapshot(data.snapshot);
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

  async function handleWebhookIngest(payload: WebhookPayload) {
    setErrorBanner(null);
    const response = await fetch("/api/ingest/webhook", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const data = (await response.json()) as {
      error?: string;
      source?: string;
      trip?: TripRecord;
      snapshot?: StoreSnapshot;
      alertEntry?: AlertDispatchRecord | null;
    };

    if (!response.ok || !data.snapshot || !data.trip) {
      throw new Error(data.error || "Webhook ingestion failed");
    }

    setSnapshot(data.snapshot);
    if (data.alertEntry) {
      setToast({
        id: data.alertEntry.id,
        kind: "ALERT",
        title: data.alertEntry.suppressed
          ? `${data.source ?? "WEBHOOK"} · SNS DEDUPLICATED`
          : `${data.source ?? "WEBHOOK"} → ${data.alertEntry.transport} DISPATCHED`,
        subtitle: `${data.alertEntry.corridorLabel} · ${data.alertEntry.recipientEmail}`,
        detail: data.alertEntry.reason,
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

  return (
    <div className="min-h-screen fog-atmosphere-bg">
      <TopBar
        mode={snapshot.mode}
        region={snapshot.region}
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

      <main className="mx-auto max-w-[1440px] px-4 py-5 lg:px-8">
        {/* Clean Page Header + Passenger / AWS Ops Segmented Toggle */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold tracking-[-0.02em] text-[#0F172A] sm:text-2xl">
              Winter Fog Connection Monitor
            </h1>
            <p className="mt-0.5 text-xs text-slate-600">
              {viewMode === "PASSENGER"
                ? "Live transfer risk & automatic fallback trains across North & East India fog corridors."
                : "Live AWS EventBridge, Lambda, DynamoDB, and deduplicated SNS telemetry."}
            </p>
          </div>

          {/* Segmented Passenger | AWS Ops Toggle */}
          <div className="flex items-center gap-2">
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

        {/* Ops-Only Engineering Telemetry Ribbon */}
        {viewMode === "OPS" && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#C7D2FE] bg-[#EEF2FF]/70 px-3.5 py-2 font-mono text-[11px] text-[#1E1B4B]">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded bg-[#0B1220] px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                {snapshot.mode} · {snapshot.region}
              </span>
              <span>
                FORMULA: (LEG2_DEP − (LEG1_ARR + DELAY)) − TRANSFER − PERSONAL
              </span>
            </div>
            <span className="inline-flex items-center gap-1 text-[#4338CA]">
              <ShieldAlert className="h-3.5 w-3.5 text-[#F59E0B]" />
              DEDUP: SNS FIRES ON MISS_LIKELY OR +30M WORSENING
            </span>
          </div>
        )}

        {errorBanner && (
          <div className="mb-4 flex items-center justify-between rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 font-mono text-xs text-[#DC2626]">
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

        {/* Hero Metric Strip */}
        <KpiStrip
          trips={snapshot.trips}
          onOpenAlertLog={() => setAlertLogOpen(true)}
        />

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
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search train #, name, or station..."
              aria-label="Search corridors by train number, name, or station code"
              className="w-full rounded-xl border border-[#E2E8F0] bg-white py-2 pl-8 pr-8 font-mono text-xs text-[#0F172A] shadow-sm placeholder:text-slate-500 focus:border-[#4F46E5] focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/15"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Connection Cards List */}
        <section
          aria-label="Monitored connecting train corridors"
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

        {/* Subtle Footer */}
        {viewMode === "OPS" && (
          <footer className="mt-8 rounded-xl border border-[#E2E8F0] bg-white/90 px-4 py-3 font-mono text-[11px] text-slate-600 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>
                PIPELINE: AMPLIFY NEXT.JS → API ROUTES → DYNAMODB (FoglineTrips) ←
                EVENTBRIDGE (rate 5m) → LAMBDA (risk-evaluator) → SNS (fogline-alerts)
              </span>
              <span className="font-semibold text-[#0F172A]">
                WINTER HACKS 2026 · REGION {snapshot.region}
              </span>
            </div>
          </footer>
        )}
      </main>

      {/* Live Toast Notification */}
      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast.id}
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
              <div className="mt-2.5 flex items-center justify-between border-t border-slate-100 pt-2 font-mono text-[10px]">
                <span className="text-slate-600">
                  KEY: {toast.alertEntry.deduplicationKey}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setAlertLogOpen(true);
                    setToast(null);
                  }}
                  className="font-bold text-[#4F46E5] underline underline-offset-4"
                >
                  INSPECT PAYLOAD →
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
        diagnostics={snapshot.diagnostics}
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
  );
}
