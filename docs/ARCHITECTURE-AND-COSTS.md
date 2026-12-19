# Fogline Architecture, Methodology & Cost Estimates

---

## 1. Risk Scoring, Forecast Heuristic & Fallback Math

### Deterministic Risk Engine (`src/lib/risk-engine.ts`)
```text
effectiveBufferMin = (leg2ScheduledDep - (leg1ScheduledArr + currentDelayMin)) - stationTransferMin
netMarginMin       = effectiveBufferMin - personalBufferMin
status             = SAFE (netMarginMin >= 20) | WATCH (0 <= netMarginMin < 20) | MISS_LIKELY (netMarginMin < 0)
baseSigmoidScore   = round2(1 / (1 + exp((netMarginMin - 6) / 11)))
riskScore          = round2(clamp(baseSigmoidScore * fogSeverityMultiplier, 0.0, 1.0))
```
- **Sigmoid parameters:** `netMarginMin` centered `6m` above zero with steepness `11m`, scaled by `FOG_MULTIPLIER_BY_LEVEL` (`LOW: 1.00`, `MODERATE: 1.12`, `SEVERE: 1.25`), clamped to `[0.00, 1.00]`. Status transitions rely strictly on the `netMarginMin` thresholds (`>= 20`, `0..19`, `< 0`).
- **Uniform Fallback Selection:** Selects the earliest Leg 2 replacement whose departure provides `>= stationTransferMin + 15m` post-arrival (`connectionMarginMin = arrivalAfterTransferMin - stationTransferMin - personalBufferMin`).

### Deterministic Fog Heuristic (`src/lib/fog-forecast.ts`)
- Visibility slip rates: `<= 75m` (`14m / 30m`), `<= 220m` (`7m / 30m`), `> 220m` (`2m / 30m`).
- Horizon escalation factors: `1.0x` (`+30m`), `2.1x` (`+60m`), `3.25x` (`+90m`).
- Station volatility constants (`MB: 1.30x`, `CNB/LKO/NDLS: 1.25x`, `HWH: 1.12x`): assumed heuristic constants to be calibrated against historical delay data.

### Timetable Provenance (`src/lib/sample-routes.ts`)
- **`HWH -> CNB -> NDLS`:** Approximate published overnight pairing `12305` (`HWH 14:05 -> CNB 04:45`) -> `12033` (`CNB 06:00 -> NDLS 11:20`), with CNB -> NDLS fallbacks (`12419` `07:36`, `12561` `09:40` approximate arr, `12553` `23:55`). See [TIMETABLES.md](./TIMETABLES.md).
- **`BBS -> HWH -> NDLS` & `LKO -> MB -> DEC`:** Published train identities (`12278`, `12301`, `12229`, `14311`) paired with fixed replay connection slots explicitly labeled `illustrative timetable` and `timetableBasis: "approximate"` across API, UI, SNS emails, and `.ics` exports.
- **Scenario Clock Persistence:** Anchored once server-side (`config#scenario-anchor` in DynamoDB `FoglineTrips`) so reloads and polls preserve consistent clocks until an owner calls `POST /api/reanchor`.

---

## 2. Design System (`Midnight Rail`)
- **Canvas:** `#F4F6F9` with subtle radial mist overlay.
- **Header:** Midnight Rail `#0B1220` with frosted status pills and single-row actions.
- **Semantic Accents:** Emerald `#059669` (`SAFE`), Amber `#D97706` (`WATCH`), Crimson `#DC2626` (`MISS_LIKELY`), Indigo `#4F46E5` (Recovery / Fallback panel), AWS Amber `#F59E0B` (telemetry tags).

---

## 3. Estimated Serverless Cost (1,000 & 10,000 Trips / Month)
- **Hackathon / Sandbox Scale:** **$0.00 / month** within AWS Free Tier (`8,640` EventBridge invocations/month, DynamoDB on-demand within 25 GB / 200M requests, SNS email within 1,000 free notifications).

| Service | 1,000 Trips / Month Usage Assumption | Estimated Cost |
| :--- | :--- | :--- |
| **AWS Lambda (`risk-evaluator`)** | 8,640 scheduled 5m scans + simulated runs (256 MB, approx. 300ms) | **approx. $0.05 – $0.15** |
| **Amazon DynamoDB (`FoglineTrips`)** | `PAY_PER_REQUEST` reads, writes, conditional dedupe locks, 10/hr cap (approx. 900K ops) | **approx. $0.45 – $0.80** |
| **Amazon SNS (`fogline-alerts` + `fogline-ops-alerts`)** | Deduplicated passenger dispatches (capped at 10/hr in sandbox) + ops alarm notices | **approx. $0.00 – $0.10** |
| **AWS Amplify SSR (`WEB_COMPUTE`)** | Next.js App Router SSR & API routes | **approx. $0.35 – $0.45** |
| **Open-Meteo Visibility Feed** | Keyless visibility/RH API for `MB`, `CNB`, `HWH` (5m cache, CC BY 4.0 non-commercial) | **$0.00** |
| **Total (1,000 Trips / Month)** | Zero idle cluster overhead | **approx. $0.85 – $1.50 / mo** |

- **10,000 Trips / Month:** `$6–$14 / month estimated` total (`approx. 8.6M` DynamoDB ops `approx. $2.50`, Lambda `approx. $1.50`, SNS `approx. $0.50–$2.00`, plus Amplify SSR bandwidth/compute). Planned scale optimizations: DynamoDB TTL on `expiresAt` and GSI partitioning instead of table scans.
