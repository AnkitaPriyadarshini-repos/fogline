"use client";

import { formatSignedMinutes } from "@/lib/format";
import type { RiskStatus, TripRecord } from "@/lib/types";

interface IndiaFogMapProps {
  trips: TripRecord[];
  activeTripId: string | null;
  onSelectTrip: (tripId: string) => void;
}

interface StationCoord {
  x: number;
  y: number;
  dx?: number;
  dy?: number;
}

const STATION_COORDS: Record<string, StationCoord> = {
  DEC: { x: 168, y: 84, dx: -24, dy: 14 },
  NDLS: { x: 186, y: 78, dx: -4, dy: -12 },
  DLI: { x: 184, y: 74, dx: -4, dy: -12 },
  MB: { x: 224, y: 76, dx: 0, dy: -12 },
  LKO: { x: 274, y: 108, dx: 12, dy: -8 },
  CNB: { x: 256, y: 122, dx: -22, dy: 15 },
  PNBE: { x: 344, y: 124, dx: 6, dy: -10 },
  HWH: { x: 422, y: 174, dx: 14, dy: 4 },
  SDAH: { x: 426, y: 172, dx: 14, dy: 4 },
  BBS: { x: 386, y: 224, dx: 14, dy: 6 },
};

function getCoord(code: string, fallbackIndex: number): StationCoord {
  const key = code.trim().toUpperCase();
  if (STATION_COORDS[key]) return STATION_COORDS[key];
  return {
    x: 220 + ((fallbackIndex * 47) % 160),
    y: 95 + ((fallbackIndex * 31) % 90),
    dx: 0,
    dy: -10,
  };
}

function buildCurvedPath(a: StationCoord, b: StationCoord, arcLift = -18): string {
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2 + arcLift;
  return `M ${a.x} ${a.y} Q ${mx} ${my} ${b.x} ${b.y}`;
}

const STATUS_COLORS: Record<
  RiskStatus,
  { stroke: string; fill: string; badge: string }
> = {
  SAFE: {
    stroke: "#10B981",
    fill: "#34D399",
    badge: "border-emerald-400/35 bg-emerald-500/15 text-emerald-300",
  },
  WATCH: {
    stroke: "#F59E0B",
    fill: "#FBBF24",
    badge: "border-amber-400/35 bg-amber-500/15 text-amber-300",
  },
  MISS_LIKELY: {
    stroke: "#F43F5E",
    fill: "#FB7185",
    badge: "border-rose-400/40 bg-rose-500/20 text-rose-200",
  },
};

export function IndiaFogMap({
  trips,
  activeTripId,
  onSelectTrip,
}: IndiaFogMapProps) {
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-center">
      {/* Inline SVG Silhouette of North & East India */}
      <div className="relative overflow-hidden rounded-xl border border-white/10 bg-[#070C17] p-2 lg:col-span-8">
        <svg
          viewBox="0 0 600 260"
          className="h-52 w-full sm:h-60"
          role="img"
          aria-label="Interactive North and East India winter fog corridor map"
        >
          <defs>
            <radialGradient id="fogGlowRed" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#F43F5E" stopOpacity="0.55" />
              <stop offset="100%" stopColor="#F43F5E" stopOpacity="0" />
            </radialGradient>
            <radialGradient id="fogGlowAmber" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#F59E0B" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#F59E0B" stopOpacity="0" />
            </radialGradient>
            <radialGradient id="fogGlowGreen" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#10B981" stopOpacity="0.35" />
              <stop offset="100%" stopColor="#10B981" stopOpacity="0" />
            </radialGradient>
          </defs>

          {/* Subtle Cartographic Grid */}
          {[60, 120, 180, 240].map((y) => (
            <line
              key={`h-${y}`}
              x1="0"
              y1={y}
              x2="600"
              y2={y}
              stroke="rgba(148,163,184,0.08)"
              strokeDasharray="3 5"
            />
          ))}
          {[120, 240, 360, 480].map((x) => (
            <line
              key={`v-${x}`}
              x1={x}
              y1="0"
              x2={x}
              y2="260"
              stroke="rgba(148,163,184,0.08)"
              strokeDasharray="3 5"
            />
          ))}

          {/* Stylized North, Central & East India Silhouette */}
          <path
            d="M 140 16 L 195 14 L 222 36 L 245 48 L 288 76 L 348 92 L 392 86 L 444 74 L 478 96 L 496 128 L 456 154 L 434 176 L 418 208 L 386 238 L 344 252 L 154 250 L 96 206 L 78 162 L 94 118 L 118 76 L 128 42 Z"
            fill="rgba(30, 41, 59, 0.48)"
            stroke="rgba(148, 163, 184, 0.25)"
            strokeWidth="1.25"
          />

          {/* Indo-Gangetic Winter Fog Belt Band */}
          <ellipse
            cx="265"
            cy="102"
            rx="145"
            ry="34"
            fill="rgba(248, 250, 252, 0.045)"
            stroke="rgba(248, 250, 252, 0.08)"
            strokeDasharray="4 4"
          />
          <text
            x="265"
            y="62"
            textAnchor="middle"
            fill="rgba(148, 163, 184, 0.65)"
            fontSize="8.5"
            fontFamily="JetBrains Mono, monospace"
            letterSpacing="1.5"
          >
            INDO-GANGETIC DENSE FOG CORRIDOR
          </text>

          {/* Corridor Arcs & Interactive Junction Nodes */}
          {trips.map((trip, idx) => {
            const p1 = getCoord(trip.leg1.fromCode, idx * 3);
            const pMid = getCoord(trip.leg1.toCode, idx * 3 + 1);
            const p2 = getCoord(trip.leg2.toCode, idx * 3 + 2);
            const color = STATUS_COLORS[trip.evaluation.status];
            const isSelected = activeTripId === trip.id;
            const haloUrl =
              trip.evaluation.status === "MISS_LIKELY"
                ? "url(#fogGlowRed)"
                : trip.evaluation.status === "WATCH"
                  ? "url(#fogGlowAmber)"
                  : "url(#fogGlowGreen)";

            return (
              <g
                key={trip.id}
                onClick={() => onSelectTrip(trip.id)}
                className="cursor-pointer"
              >
                {/* Leg 1 Arc */}
                <path
                  d={buildCurvedPath(p1, pMid, -16)}
                  fill="none"
                  stroke={color.stroke}
                  strokeWidth={isSelected ? 2.6 : 1.8}
                  strokeDasharray="5 4"
                  opacity={isSelected ? 1 : 0.85}
                />
                {/* Leg 2 Arc */}
                <path
                  d={buildCurvedPath(pMid, p2, -22)}
                  fill="none"
                  stroke={color.stroke}
                  strokeWidth={isSelected ? 2.6 : 1.8}
                  strokeDasharray="5 4"
                  opacity={isSelected ? 1 : 0.85}
                />

                {/* Origin Dot */}
                <circle cx={p1.x} cy={p1.y} r="3" fill="#CBD5E1" />
                <text
                  x={p1.x + (p1.dx ?? 0)}
                  y={p1.y + (p1.dy ?? -8)}
                  fill="#94A3B8"
                  fontSize="9"
                  fontWeight="600"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {trip.leg1.fromCode}
                </text>

                {/* Destination Dot */}
                <circle cx={p2.x} cy={p2.y} r="3" fill="#CBD5E1" />
                <text
                  x={p2.x + (p2.dx ?? 0)}
                  y={p2.y + (p2.dy ?? -8)}
                  fill="#94A3B8"
                  fontSize="9"
                  fontWeight="600"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {trip.leg2.toCode}
                </text>

                {/* Transfer Junction Fog Halo & Dot */}
                <circle cx={pMid.x} cy={pMid.y} r="22" fill={haloUrl} />
                {trip.evaluation.status === "MISS_LIKELY" && (
                  <circle
                    cx={pMid.x}
                    cy={pMid.y}
                    r="11"
                    fill="none"
                    stroke="#F43F5E"
                    strokeWidth="1.2"
                    opacity="0.7"
                  >
                    <animate
                      attributeName="r"
                      values="6;16;6"
                      dur="2s"
                      repeatCount="indefinite"
                    />
                    <animate
                      attributeName="opacity"
                      values="0.85;0.1;0.85"
                      dur="2s"
                      repeatCount="indefinite"
                    />
                  </circle>
                )}
                <circle
                  cx={pMid.x}
                  cy={pMid.y}
                  r={isSelected ? 5.5 : 4.5}
                  fill={color.fill}
                  stroke="#FFFFFF"
                  strokeWidth="1.5"
                />
                <text
                  x={pMid.x + (pMid.dx ?? 0)}
                  y={pMid.y + (pMid.dy ?? -10)}
                  fill="#FFFFFF"
                  fontSize="9.5"
                  fontWeight="700"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {trip.leg1.toCode} (+{trip.currentDelayMin}m)
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Interactive Junction Legend */}
      <div className="space-y-2 lg:col-span-4">
        {trips.map((trip) => {
          const color = STATUS_COLORS[trip.evaluation.status];
          const isSelected = activeTripId === trip.id;
          return (
            <button
              key={trip.id}
              type="button"
              onClick={() => onSelectTrip(trip.id)}
              className={`w-full rounded-xl border p-2.5 text-left transition-all hover:border-white/30 hover:bg-white/[0.08] ${
                isSelected
                  ? "border-[#4F46E5] bg-white/[0.09]"
                  : "border-white/10 bg-white/[0.04]"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-bold text-white">
                  {trip.corridorLabel}
                </span>
                <span
                  className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold ${color.badge}`}
                >
                  {trip.evaluation.status}
                </span>
              </div>
              <div className="mt-1 flex items-center justify-between font-mono text-[10px] text-slate-400">
                <span>
                  Junction: <strong className="text-slate-200">{trip.leg1.toCode}</strong>
                </span>
                <span style={{ color: color.fill }} className="font-semibold">
                  +{trip.currentDelayMin}m · MARGIN{" "}
                  {formatSignedMinutes(trip.evaluation.netMarginMin)}
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
