"use client";

import { ArrowRight, CloudFog, Radio } from "lucide-react";
import { formatSignedMinutes } from "@/lib/format";
import type { RiskStatus, TripRecord } from "@/lib/types";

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
    line: string;
    badge: string;
    text: string;
  }
> = {
  SAFE: {
    dot: "bg-emerald-400 border-emerald-200",
    glow: "shadow-[0_0_12px_rgba(16,185,129,0.75)]",
    line: "from-emerald-500/70 via-emerald-400/50 to-emerald-500/30",
    badge: "border-emerald-400/35 bg-emerald-500/15 text-emerald-300",
    text: "text-emerald-300",
  },
  WATCH: {
    dot: "bg-amber-400 border-amber-200",
    glow: "shadow-[0_0_12px_rgba(245,158,11,0.75)]",
    line: "from-amber-500/70 via-amber-400/50 to-amber-500/30",
    badge: "border-amber-400/35 bg-amber-500/15 text-amber-300",
    text: "text-amber-300",
  },
  MISS_LIKELY: {
    dot: "bg-rose-500 border-rose-200",
    glow: "shadow-[0_0_14px_rgba(244,63,94,0.9)]",
    line: "from-rose-500/80 via-rose-400/50 to-indigo-400/60",
    badge: "border-rose-400/40 bg-rose-500/20 text-rose-200",
    text: "text-rose-300",
  },
};

export function CorridorSchematic({
  trips,
  activeTripId,
  onSelectTrip,
}: CorridorSchematicProps) {
  if (trips.length === 0) return null;

  return (
    <section
      aria-label="Live Indian Railways fog corridor schematic"
      className="relative overflow-hidden rounded-xl border border-slate-800 bg-[#0B1220] p-3.5 text-white shadow-sm"
      style={{
        backgroundImage:
          "radial-gradient(600px circle at 85% 0%, rgba(79,70,229,0.16), transparent 60%), linear-gradient(to right, rgba(255,255,255,0.03) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.03) 1px, transparent 1px)",
        backgroundSize: "auto, 24px 24px, 24px 24px",
      }}
    >
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-300">
          <Radio className="h-3.5 w-3.5 text-[#F59E0B]" />
          <span>Live Corridor Fog Schematic</span>
        </div>
        <span className="font-mono text-[10px] text-slate-400">
          CLICK ANY CORRIDOR TO FOCUS &amp; INSPECT
        </span>
      </div>

      <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
        {trips.map((trip) => {
          const st = NODE_STYLES[trip.evaluation.status];
          const isSelected = activeTripId === trip.id;
          const isDelayed = trip.currentDelayMin > 0;

          return (
            <button
              key={trip.id}
              type="button"
              onClick={() => onSelectTrip(trip.id)}
              className={`group rounded-lg border p-3 text-left transition-all hover:border-white/30 hover:bg-white/[0.07] active:scale-[0.99] ${
                isSelected
                  ? "border-[#4F46E5] bg-white/[0.09] ring-1 ring-[#4F46E5]/60"
                  : "border-white/10 bg-white/[0.04]"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-bold tracking-tight text-white">
                  {trip.corridorLabel}
                </span>
                <span
                  className={`rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-bold ${st.badge}`}
                >
                  {trip.evaluation.status}
                </span>
              </div>

              {/* Connected Rail Schematic Line */}
              <div className="my-3 flex items-center gap-1.5">
                <div className="flex flex-col items-start">
                  <span className="h-2 w-2 rounded-full bg-slate-300" />
                  <span className="mt-1 font-mono text-[10px] font-semibold text-slate-300">
                    {trip.leg1.fromCode}
                  </span>
                </div>

                <div
                  className={`h-[2px] flex-1 bg-gradient-to-r ${st.line}`}
                />

                {/* Junction Transfer Dot with Pulsing Fog Halo */}
                <div className="relative flex flex-col items-center">
                  <div className="relative flex items-center justify-center">
                    {trip.evaluation.status === "MISS_LIKELY" && (
                      <span
                        className="absolute -inset-2 animate-ping rounded-full bg-rose-500/45"
                        aria-hidden="true"
                      />
                    )}
                    {isDelayed && trip.evaluation.status === "WATCH" && (
                      <span
                        className="absolute -inset-1.5 animate-pulse rounded-full bg-amber-400/35"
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

              <div className="flex items-center justify-between font-mono text-[10px] text-slate-400">
                <span className="inline-flex items-center gap-1">
                  {trip.leg1.trainNumber}
                  <ArrowRight className="h-2.5 w-2.5 text-slate-500" />
                  {trip.evaluation.selectedFallback
                    ? `${trip.evaluation.selectedFallback.trainNumber} (ALT)`
                    : trip.leg2.trainNumber}
                </span>
                <span className={`font-semibold ${st.text}`}>
                  +{trip.currentDelayMin}m · MARGIN{" "}
                  {formatSignedMinutes(trip.evaluation.netMarginMin)}
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
