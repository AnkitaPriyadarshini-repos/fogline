"use client";

import { ArrowRight, CloudFog, MapPin, Radio, Route } from "lucide-react";
import { useState } from "react";
import { formatSignedMinutes, STATUS_STYLES } from "@/lib/format";
import type { RiskStatus, TripRecord } from "@/lib/types";
import { IndiaFogMap } from "./IndiaFogMap";

interface CorridorSchematicProps {
  trips: TripRecord[];
  activeTripId: string | null;
  onSelectTrip: (tripId: string) => void;
}

const NODE_STYLES: Record<
  RiskStatus,
  {
    dot: string;
    glow: string;
    fogAura: string;
    line: string;
    badge: string;
    text: string;
    bottomBar: string;
  }
> = {
  SAFE: {
    dot: "bg-emerald-400 border-emerald-200",
    glow: "shadow-[0_0_12px_rgba(16,185,129,0.75)]",
    fogAura: "bg-emerald-400/20",
    line: "from-emerald-500/70 via-emerald-400/50 to-emerald-500/30",
    badge: "border-emerald-400/35 bg-emerald-500/15 text-emerald-300",
    text: "text-emerald-300",
    bottomBar: "bg-emerald-400",
  },
  WATCH: {
    dot: "bg-amber-400 border-amber-200",
    glow: "shadow-[0_0_12px_rgba(245,158,11,0.75)]",
    fogAura: "bg-amber-400/25",
    line: "from-amber-500/70 via-amber-400/50 to-amber-500/30",
    badge: "border-amber-400/35 bg-amber-500/15 text-amber-300",
    text: "text-amber-300",
    bottomBar: "bg-amber-400",
  },
  MISS_LIKELY: {
    dot: "bg-rose-500 border-rose-200",
    glow: "shadow-[0_0_16px_rgba(244,63,94,0.9)]",
    fogAura: "bg-rose-500/30",
    line: "from-rose-500/80 via-rose-400/50 to-indigo-400/60",
    badge: "border-rose-400/40 bg-rose-500/20 text-rose-200",
    text: "text-rose-300",
    bottomBar: "bg-rose-500",
  },
};

export function CorridorSchematic({
  trips,
  activeTripId,
  onSelectTrip,
}: CorridorSchematicProps) {
  const [mode, setMode] = useState<"SCHEMATIC" | "MAP">("SCHEMATIC");

  if (trips.length === 0) return null;

  return (
    <section
      id="corridor-schematic"
      aria-label="Monitored Indian Railways fog corridor schematic (scenario replay)"
      className="relative overflow-hidden rounded-2xl border border-slate-800/90 bg-[#0B1220] p-4 text-white shadow-lg shadow-slate-900/10"
      style={{
        backgroundImage:
          "radial-gradient(640px circle at 85% 0%, rgba(79,70,229,0.18), transparent 60%), radial-gradient(480px circle at 15% 100%, rgba(16,185,129,0.08), transparent 55%), linear-gradient(to right, rgba(255,255,255,0.025) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.025) 1px, transparent 1px)",
        backgroundSize: "auto, auto, 28px 28px, 28px 28px",
      }}
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-300">
          <Radio className="h-3.5 w-3.5 text-[#F59E0B]" />
          <span>Live Monitoring · Scenario Replay</span>
        </div>

        <div className="flex items-center gap-3">
          <span className="hidden font-mono text-[10px] text-slate-400 sm:inline">
            CLICK ANY CORRIDOR TO FOCUS
          </span>

          {/* Compact Schematic | India Map Toggle */}
          <div
            role="group"
            aria-label="Corridor visualization mode"
            className="inline-flex rounded-lg border border-white/15 bg-white/5 p-0.5 font-mono text-[10px]"
          >
            <button
              type="button"
              onClick={() => setMode("SCHEMATIC")}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-semibold transition-colors ${
                mode === "SCHEMATIC"
                  ? "bg-white text-[#0B1220]"
                  : "text-slate-300 hover:text-white"
              }`}
            >
              <Route className="h-3 w-3" />
              Schematic
            </button>
            <button
              type="button"
              onClick={() => setMode("MAP")}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-semibold transition-colors ${
                mode === "MAP"
                  ? "bg-white text-[#0B1220]"
                  : "text-slate-300 hover:text-white"
              }`}
            >
              <MapPin className="h-3 w-3" />
              India Map
            </button>
          </div>
        </div>
      </div>

      {mode === "MAP" ? (
        <IndiaFogMap
          trips={trips}
          activeTripId={activeTripId}
          onSelectTrip={onSelectTrip}
        />
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {trips.map((trip) => {
            const st = NODE_STYLES[trip.evaluation.status];
            const isSelected = activeTripId === trip.id;
            const isDelayed = trip.currentDelayMin > 0;

            return (
              <button
                key={trip.id}
                type="button"
                onClick={() => onSelectTrip(trip.id)}
                className={`group relative overflow-hidden rounded-xl border p-3.5 text-left transition-all hover:border-white/30 hover:bg-white/[0.07] active:scale-[0.99] ${
                  isSelected
                    ? "border-indigo-400/50 bg-white/[0.06] ring-1 ring-indigo-400/60"
                    : "border-white/10 bg-white/[0.04] opacity-85 hover:opacity-100"
                }`}
              >
                {isSelected && (
                  <span
                    className={`absolute inset-x-0 bottom-0 h-[1.5px] ${st.bottomBar}`}
                    aria-hidden="true"
                  />
                )}
                {isDelayed && (
                  <div
                    className={`pointer-events-none absolute left-1/2 top-1/2 h-24 w-24 -translate-x-1/2 -translate-y-1/2 rounded-full blur-2xl ${st.fogAura}`}
                    aria-hidden="true"
                  />
                )}

                <div className="relative flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold tracking-tight text-white">
                    {trip.corridorLabel}
                  </span>
                  <span
                    className={`rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-bold ${st.badge}`}
                  >
                    {STATUS_STYLES[trip.evaluation.status].label}
                  </span>
                </div>

                {/* Connected Rail Schematic Line */}
                <div className="relative my-3.5 flex items-center gap-2">
                  <div className="flex flex-col items-start">
                    <span className="h-2 w-2 rounded-full bg-slate-300" />
                    <span className="mt-1 font-mono text-[10px] font-semibold text-slate-300">
                      {trip.leg1.fromCode}
                    </span>
                  </div>

                  <div
                    className={`h-[2px] flex-1 bg-gradient-to-r ${st.line}`}
                  />

                  <div className="relative flex flex-col items-center">
                    <div className="relative flex items-center justify-center">
                      {trip.evaluation.status === "MISS_LIKELY" && (
                        <span
                          className="absolute -inset-2.5 animate-ping rounded-full bg-rose-500/40"
                          aria-hidden="true"
                        />
                      )}
                      {isDelayed && (
                        <span
                          className={`absolute -inset-2 rounded-full blur-sm ${st.fogAura}`}
                          aria-hidden="true"
                        />
                      )}
                      <span
                        className={`relative h-3 w-3 rounded-full border ${st.dot} ${st.glow}`}
                      />
                    </div>
                    <span
                      className={`mt-1 inline-flex items-center gap-1 font-mono text-[10px] font-bold ${st.text}`}
                    >
                      {isDelayed && <CloudFog className="h-2.5 w-2.5" />}
                      {trip.leg1.toCode}
                    </span>
                  </div>

                  <div
                    className={`h-[2px] flex-1 bg-gradient-to-r ${st.line}`}
                  />

                  <div className="flex flex-col items-end">
                    <span className="h-2 w-2 rounded-full bg-slate-300" />
                    <span className="mt-1 font-mono text-[10px] font-semibold text-slate-300">
                      {trip.leg2.toCode}
                    </span>
                  </div>
                </div>

                <div className="relative flex items-center justify-between font-mono text-[10px] tabular-nums text-slate-400">
                  <span className="inline-flex items-center gap-1">
                    {trip.leg1.trainNumber}
                    <ArrowRight className="h-2.5 w-2.5 text-slate-500" />
                    {trip.evaluation.selectedFallback
                      ? `${trip.evaluation.selectedFallback.trainNumber} (ALT)`
                      : trip.leg2.trainNumber}
                  </span>
                  <span className={`font-semibold tabular-nums ${st.text}`}>
                    +{trip.currentDelayMin}m · MARGIN{" "}
                    {formatSignedMinutes(trip.evaluation.netMarginMin)}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
