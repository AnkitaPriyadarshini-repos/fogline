"use client";

import { formatSignedMinutes, STATUS_STYLES } from "@/lib/format";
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
  anchor?: "start" | "middle" | "end";
  zone?: string;
}

/**
 * Geographic projection mapped onto a 600x260 schematic canvas:
 *   Longitude 75°E -> 90°E  (x: 90 -> 510)
 *   Latitude  30°N -> 19°N  (y: 35 -> 235)
 * Zero distorted political borders — pure calibrated rail corridor schematic.
 */
const STATION_COORDS: Record<string, StationCoord> = {
  DEC: { x: 148, y: 66, dx: -10, dy: 14, anchor: "end", zone: "NR" },
  NDLS: { x: 156, y: 60, dx: -10, dy: -8, anchor: "end", zone: "NR" },
  DLI: { x: 156, y: 56, dx: -10, dy: -10, anchor: "end", zone: "NR" },
  MB: { x: 204, y: 58, dx: 0, dy: -12, anchor: "middle", zone: "NR" },
  LKO: { x: 268, y: 94, dx: 10, dy: -6, anchor: "start", zone: "NR" },
  CNB: { x: 252, y: 106, dx: -10, dy: 14, anchor: "end", zone: "NCR" },
  PNBE: { x: 382, y: 118, dx: 8, dy: -8, anchor: "start", zone: "ECR" },
  HWH: { x: 468, y: 170, dx: 10, dy: 4, anchor: "start", zone: "ER" },
  SDAH: { x: 472, y: 168, dx: 10, dy: 4, anchor: "start", zone: "ER" },
  BBS: { x: 400, y: 214, dx: 10, dy: 8, anchor: "start", zone: "ECoR" },
};

function getCoord(code: string, fallbackIndex: number): StationCoord {
  const key = code.trim().toUpperCase();
  if (STATION_COORDS[key]) return STATION_COORDS[key];
  return {
    x: 220 + ((fallbackIndex * 47) % 160),
    y: 95 + ((fallbackIndex * 31) % 90),
    dx: 0,
    dy: -10,
    anchor: "middle",
  };
}

function buildCurvedPath(a: StationCoord, b: StationCoord, arcLift = -14): string {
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
      {/* Minimal Calibrated North & East India Rail Corridor Schematic */}
      <div className="relative overflow-hidden rounded-xl border border-white/10 bg-[#070C17] p-2 lg:col-span-8">
        <svg
          viewBox="0 0 600 250"
          className="h-52 w-full sm:h-60"
          role="img"
          aria-label="Calibrated North and East India rail corridor schematic"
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
            <linearGradient id="bayCoast" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#0EA5E9" stopOpacity="0.02" />
              <stop offset="100%" stopColor="#0EA5E9" stopOpacity="0.11" />
            </linearGradient>
          </defs>

          {/* Subtle Lat/Lon Graticule */}
          {[50, 100, 150, 200].map((y) => (
            <line
              key={`h-${y}`}
              x1="24"
              y1={y}
              x2="576"
              y2={y}
              stroke="rgba(148,163,184,0.08)"
              strokeDasharray="3 5"
            />
          ))}
          {[120, 240, 360, 480].map((x) => (
            <line
              key={`v-${x}`}
              x1={x}
              y1="20"
              x2={x}
              y2="235"
              stroke="rgba(148,163,184,0.08)"
              strokeDasharray="3 5"
            />
          ))}

          {/* Schematic East Coast & Bay of Bengal Reference Arc */}
          <path
            d="M 380 245 Q 418 205 478 175 L 580 175 L 580 245 Z"
            fill="url(#bayCoast)"
          />
          <path
            d="M 380 245 Q 418 205 486 172"
            fill="none"
            stroke="rgba(56, 189, 248, 0.25)"
            strokeWidth="1.2"
            strokeDasharray="2 3"
          />
          <text
            x="512"
            y="222"
            textAnchor="middle"
            fill="rgba(125, 211, 252, 0.45)"
            fontSize="8"
            fontFamily="JetBrains Mono, monospace"
            letterSpacing="1.2"
          >
            BAY OF BENGAL
          </text>

          {/* Indo-Gangetic Winter Fog Belt Band */}
          <ellipse
            cx="268"
            cy="90"
            rx="155"
            ry="38"
            fill="rgba(248, 250, 252, 0.04)"
            stroke="rgba(248, 250, 252, 0.1)"
            strokeDasharray="4 4"
          />
          <text
            x="300"
            y="20"
            textAnchor="middle"
            fill="rgba(148, 163, 184, 0.7)"
            fontSize="8.5"
            fontFamily="JetBrains Mono, monospace"
            letterSpacing="1.4"
          >
            RAIL CORRIDOR SCHEMATIC · NORTH &amp; EAST INDIA (20°N–30°N · 77°E–89°E)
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
                  d={buildCurvedPath(p1, pMid, -12)}
                  fill="none"
                  stroke={color.stroke}
                  strokeWidth={isSelected ? 2.6 : 1.8}
                  strokeDasharray="5 4"
                  opacity={isSelected ? 1 : 0.85}
                />
                {/* Leg 2 Arc */}
                <path
                  d={buildCurvedPath(pMid, p2, idx === 0 ? -8 : -16)}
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
                  textAnchor={p1.anchor ?? "middle"}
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
                  textAnchor={p2.anchor ?? "middle"}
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
                  textAnchor={pMid.anchor ?? "middle"}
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
                  {STATUS_STYLES[trip.evaluation.status].label}
                </span>
              </div>
              <div className="mt-1 flex items-center justify-between font-mono text-[10px] text-slate-400">
                <span>
                  Junction:{" "}
                  <strong className="text-slate-200">{trip.leg1.toCode}</strong>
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
