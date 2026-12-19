# Fogline — Hackathon & AWS Builder Center Submission Draft

## One-Line Pitch
Fogline is an event-driven winter fog delay engine for multi-leg Indian railway journeys on AWS (`Amplify Gen 2`, `EventBridge`, `Lambda`, `DynamoDB`, `SNS`, `SQS`, `CloudWatch`) that calculates connection risk deterministically, selects the earliest viable recovery train, and suppresses duplicate alerts using atomic DynamoDB locks.

---

## Problem
Winter dense fog across the Indo-Gangetic belt (`CNB`, `LKO`, `MB`, `NDLS`, `HWH`) regularly delays long-distance trains by 45–180+ minutes. Passengers traveling on **separate tickets (broken journeys)**—where Ticket 1 ends at the junction and Ticket 2 is a separate booking—lose their second ticket when a transfer collapses late at the junction, after same-day alternatives are already gone.

## Solution
Fogline monitors multi-leg separate-ticket rail corridors continuously:
1. **Deterministic Connection Risk:** Evaluates `effectiveBufferMin = (leg2ScheduledDep - (leg1ScheduledArr + delayMin)) - stationTransferMin` and `netMarginMin = effectiveBufferMin - personalBufferMin` (`SAFE >= 20`, `WATCH 0..19`, `MISS_LIKELY < 0`), pausing alerts once Leg 1 arrives (`Leg 1 arrived; connection window closed`).
2. **Automatic Fallback Selection:** When `MISS_LIKELY` hits, picks the earliest Leg 2 candidate departing at least `stationTransferMin + 15m` post-arrival (`connectionMarginMin = arrivalAfterTransferMin - stationTransferMin - personalBufferMin`).
3. **Actionable Traveler Tools:** Provides RFC-5545 `.ics` calendar export, localized alert previews (`English`, `हिन्दी`, `ଓଡ଼ିଆ`) advising passengers to check IRCTC rules for rebooking/cancellation, WhatsApp share links, and booking-text parsing (`POST /api/trips/parse-pnr`).

---

## AWS Services & Why Each Was Chosen
- **AWS Amplify Hosting (`WEB_COMPUTE`) & Gen 2:** Hosts Next.js 15 App Router SSR and API routes with least-privilege `FoglineAmplifyComputeRole` IAM permissions.
- **Amazon DynamoDB (`FoglineTrips`, `PAY_PER_REQUEST`):** Persists trip states, server-side scenario anchor (`config#scenario-anchor`), durable `sentAlerts` receipts with IST `cycleId` (never erased by re-anchoring and immune to 12-entry `auditTrail` rotation), per-journey-cycle conditional dedupe locks (`attribute_not_exists(id) OR expiresAt < :nowSec`), and the hourly SNS publish cap (`sns-cap#YYYY-MM-DDTHH`).
- **Amazon EventBridge (`fogline-5min-fog-poll`, `rate(5 minutes)`):** Periodically invokes `risk-evaluator` Lambda across monitored corridors with `retryAttempts: 2` and DLQ fallback.
- **AWS Lambda (`risk-evaluator`):** Evaluates trips on schedule and manual/webhook triggers, emitting `Fogline/Evaluator MaxTripStalenessSeconds` via CloudWatch EMF logs.
- **Amazon SQS (`fogline-evaluator-dlq`):** Captures failed EventBridge deliveries and async Lambda `onFailure` invocations (`14d` retention).
- **Amazon SNS (`fogline-alerts` & `fogline-ops-alerts`):** Isolates passenger notifications (`fogline-alerts`) from operational CloudWatch alarms (`fogline-ops-alerts`).
- **Amazon CloudWatch:** Monitors `MaxTripStalenessSeconds > 600s` (`treatMissingData: BREACHING`), Lambda `Errors`, and DLQ visible message depth, notifying `fogline-ops-alerts` on Alarm and OK transitions.

---

## What Is Real vs. Simulated
- **Real / Live:** AWS Amplify SSR runtime, DynamoDB `FoglineTrips` persistence & conditional locks, Lambda `risk-evaluator` invocations, EventBridge 5m schedule, real Amazon SNS email delivery (`snsMessageId`), SQS DLQ / CloudWatch alarms, and live junction visibility/humidity labeled **`Live now · Open-Meteo`** (CC BY 4.0, 5m cache).
- **Simulated / Approximate / Scenario:** Train running delays and fog replay (`NTES` has no public API, modeled via signed webhook `POST /api/webhook`); explicit **`Scenario fog event at HH:MM IST (not now)`** labels separate replay times from live weather; deterministic heuristic delay escalation (`fog-forecast.ts`, not ML); corridor fog multipliers (heuristic assumptions awaiting calibration). All 16 seeded and fallback train timetables carry `timetableBasis: "approximate"` (see [docs/TIMETABLES.md](./TIMETABLES.md)), verified against **53 / 53 passing** Vitest unit/route tests across 12 suites.

---

## Security & Resilience Choices
- **Fail-Closed Ingestion Auth:** `POST /api/webhook` and `/api/ingest/webhook` enforce `X-Fogline-Signature` HMAC-SHA256 verification via `crypto.timingSafeEqual` (`401` when unsigned or unconfigured).
- **UI Abuse Friction vs. Hard Publish Cap:** Interactive demo endpoints (`/api/poll`, `/api/simulate`, `/api/reanchor`, `POST /api/trips`) require either `X-Fogline-Signature` or a rotating 30m `X-Fogline-Ui-Token` + `8 req/min` edge limit (`429` + `Retry-After` + `resetAt`). `POST /api/reanchor` cannot publish to SNS and preserves `sentAlerts`, `alertLog`, and `alertCount` across cycles. This layer is **abuse friction, not authentication**; the true cost/inbox boundary is the **global durable DynamoDB 10/hr SNS publish cap** plus per-cycle conditional dedupe locks.
- **Sanitized Public Read API:** `GET /api/trips` and `GET /api/health` strip diagnostics, ARNs, AWS account IDs, and recipient email addresses.

---

## Estimated Cost & Roadmap
- **Cost:** `$0.00 / mo` under AWS Free Tier at demo scale; `approx. $0.85–$1.50 / mo` per 1,000 monitored trips (`approx. $6–$14 / mo` at 10,000 trips). See [docs/ARCHITECTURE-AND-COSTS.md](./ARCHITECTURE-AND-COSTS.md).
- **Region & Production Roadmap:** Provisioned in `ap-southeast-2` (Sydney) for the hackathon sandbox; production Indian deployment targets `ap-south-1` (Mumbai) for Indian data residency and lower regional latency, Cognito user auth, DynamoDB TTL + GSI query partitioning, commercial IMD/METAR weather feed, and TRAI DLT registration for Indian SMS.
