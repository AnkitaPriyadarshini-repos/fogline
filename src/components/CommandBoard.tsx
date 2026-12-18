"use client";

import { AnimatePresence, motion } from "framer-motion";
import { BellRing, ShieldCheck, X } from "lucide-react";
import { useMemo, useState } from "react";
import type {
  AlertDispatchRecord,
  CreateTripInput,
  StoreSnapshot,
  TripRecord,
} from "@/lib/types";
import { AddTripModal } from "./AddTripModal";
import { AlertDispatchDrawer } from "./AlertDispatchDrawer";
import { KpiStrip } from "./KpiStrip";
import { RiskBreakdown } from "./RiskBreakdown";
import { TopBar, type FilterOption } from "./TopBar";
import { TripCard } from "./TripCard";

interface CommandBoardProps {
  initialSnapshot: StoreSnapshot;
}

export function CommandBoard({ initialSnapshot }: CommandBoardProps) {
  const [snapshot, setSnapshot] = useState<StoreSnapshot>(initialSnapshot);
  const [filter, setFilter] = useState<FilterOption>("ALL");
  const [simulatingId, setSimulatingId] = useState<string | null>(null);
  const [inspectedTripId, setInspectedTripId] = useState<string | null>(null);
  const [alertLogOpen, setAlertLogOpen] = useState(false);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [toastAlert, setToastAlert] = useState<AlertDispatchRecord | null>(null);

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
    if (filter === "ALL") return snapshot.trips;
    return snapshot.trips.filter((t) => t.evaluation.status === filter);
  }, [snapshot.trips, filter]);

  const inspectedTrip = useMemo<TripRecord | null>(() => {
    if (!inspectedTripId) return null;
    return snapshot.trips.find((t) => t.id === inspectedTripId) ?? null;
  }, [snapshot.trips, inspectedTripId]);

  const totalAlertsDispatched = useMemo(
    () => snapshot.trips.reduce((acc, t) => acc + t.alertCount, 0),
    [snapshot.trips]
  );

  async function handleSimulate(
    tripId: string,
    options: { deltaMin?: number; reset?: boolean }
  ) {
    setSimulatingId(tripId);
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
        alertEntry: AlertDispatchRecord | null;
      };

      setSnapshot(data.snapshot);
      if (data.alertEntry) {
        setToastAlert(data.alertEntry);
      }
    } finally {
      setSimulatingId(null);
    }
  }

  async function handleCreateTrip(input: CreateTripInput) {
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
      setToastAlert(data.alertEntry);
    }
  }

  return (
    <div className="min-h-screen swiss-grid-bg">
      <TopBar
        mode={snapshot.mode}
        region={snapshot.region}
        filter={filter}
        onFilterChange={setFilter}
        counts={counts}
        alertCount={totalAlertsDispatched}
        onOpenAddModal={() => setAddModalOpen(true)}
        onOpenAlertLog={() => setAlertLogOpen(true)}
      />

      <main className="mx-auto max-w-[1400px] px-4 py-6 sm:px-6">
        {/* Console Section Header */}
        <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
          <div>
            <div className="font-mono text-[11px] uppercase tracking-wider text-[#5C5C57]">
              NORTH &amp; EAST INDIA WINTER FOG OPERATIONS · REAL-TIME CONNECTION MATRIX
            </div>
            <h1 className="mt-0.5 text-xl font-bold tracking-[-0.02em] text-[#111111] sm:text-2xl">
              Railway Connection Command Board
            </h1>
          </div>
          <div className="font-mono text-[11px] text-[#5C5C57]">
            FORMULA: (LEG2_DEP − (LEG1_ARR + DELAY)) − TRANSFER − PERSONAL
          </div>
        </div>

        {/* Hero Metric Strip */}
        <KpiStrip
          trips={snapshot.trips}
          onOpenAlertLog={() => setAlertLogOpen(true)}
        />

        {/* Connection Cards List */}
        <section
          aria-label="Monitored connecting train corridors"
          className="mt-5 space-y-4"
        >
          {filteredTrips.length === 0 ? (
            <div className="border border-[#E2E2DD] bg-white p-8 text-center font-mono text-xs text-[#5C5C57]">
              No corridors currently in{" "}
              <span className="font-bold text-[#111111]">{filter}</span> state.{" "}
              <button
                type="button"
                onClick={() => setFilter("ALL")}
                className="underline underline-offset-4 text-[#111111]"
              >
                Show all monitored corridors
              </button>
              .
            </div>
          ) : (
            filteredTrips.map((trip) => (
              <TripCard
                key={trip.id}
                trip={trip}
                isSimulating={simulatingId === trip.id}
                onSimulate={handleSimulate}
                onInspect={(t) => setInspectedTripId(t.id)}
              />
            ))
          )}
        </section>

        {/* Architectural Telemetry Footer */}
        <footer className="mt-8 border border-[#E2E2DD] bg-[#FFFFFF] px-4 py-3 font-mono text-[11px] text-[#5C5C57]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              PIPELINE: AMPLIFY NEXT.JS → API ROUTES → DYNAMODB (FoglineTrips) ←
              EVENTBRIDGE (rate 5m) → LAMBDA (risk-evaluator) → SNS (fogline-alerts)
            </span>
            <span className="text-[#111111]">
              WINTER HACKS 2026 · REGION {snapshot.region}
            </span>
          </div>
        </footer>
      </main>

      {/* Live SNS Alert Toast Notification */}
      <AnimatePresence>
        {toastAlert && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            transition={{ duration: 0.2 }}
            className={`fixed bottom-5 right-5 z-40 w-[calc(100vw-2.5rem)] max-w-md border bg-[#FFFFFF] p-4 shadow-xl ${
              toastAlert.suppressed
                ? "border-[#C27803]"
                : "border-[#C81E1E]"
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 font-mono text-xs font-bold">
                {toastAlert.suppressed ? (
                  <>
                    <ShieldCheck className="h-4 w-4 text-[#C27803]" />
                    <span className="text-[#C27803]">
                      SNS ALERT DEDUPLICATED (SUPPRESSED)
                    </span>
                  </>
                ) : (
                  <>
                    <BellRing className="h-4 w-4 text-[#C81E1E]" />
                    <span className="text-[#C81E1E]">
                      {toastAlert.transport} DISPATCHED
                    </span>
                  </>
                )}
              </div>
              <button
                type="button"
                onClick={() => setToastAlert(null)}
                className="text-[#5C5C57] hover:text-[#111111]"
                aria-label="Dismiss notification"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="mt-2 font-mono text-xs font-semibold text-[#111111]">
              {toastAlert.corridorLabel} · {toastAlert.recipientEmail}
            </div>
            <p className="mt-1 font-mono text-[11px] text-[#5C5C57]">
              {toastAlert.reason}
            </p>
            <div className="mt-2 flex items-center justify-between border-t border-[#E2E2DD] pt-2 font-mono text-[10px]">
              <span className="text-[#5C5C57]">
                KEY: {toastAlert.deduplicationKey}
              </span>
              <button
                type="button"
                onClick={() => {
                  setAlertLogOpen(true);
                  setToastAlert(null);
                }}
                className="font-bold underline underline-offset-4 text-[#111111]"
              >
                INSPECT PAYLOAD →
              </button>
            </div>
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
    </div>
  );
}
