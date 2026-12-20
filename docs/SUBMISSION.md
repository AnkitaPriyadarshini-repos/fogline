# Fogline — Winter Hacks (Bharat Builds) Submission Pack

> **Links:** Live App `https://main.dy3m6l0h1cobn.amplifyapp.com` · Read-Only Judge Replay `/judge` · Sanitized Evidence `/evidence` · Demo Video https://youtu.be/E-fGwXFllAk · [Backup Mirror (Google Drive)](https://drive.google.com/file/d/1TAXXMPUsuoE2GxTEfvusiLFppb7LTjVq/view?usp=drivesdk)

---

## 50-Word Summary
Fogline is an event-driven AWS monitoring engine for Indian railway passengers traveling on separate tickets across winter fog corridors. It evaluates connection margins deterministically before transfer junctions, surfaces the earliest viable fallback train, combines live Open-Meteo junction visibility with replayable scenario controls, and enforces per-cycle DynamoDB alert deduplication (`60` automated tests).

---

## 150-Word Summary
Passengers traveling across India on separate tickets—where Ticket 1 ends at a junction like Howrah, Kanpur Central, or Moradabad and Ticket 2 is booked independently—have no built-in protection when winter fog delays Leg 1. Discovering a collapsed transfer after arrival leaves them stranded with missed onward bookings.

Fogline addresses this on AWS Amplify Gen 2 (`ap-southeast-2`). An EventBridge 5-minute schedule invokes a `risk-evaluator` Lambda backed by DynamoDB (`FoglineTrips`) to compute `effectiveBufferMin` and `netMarginMin` (`SAFE >= 20`, `WATCH 0..19`, `MISS_LIKELY < 0`). When a connection becomes `MISS_LIKELY`, Fogline selects the earliest viable fallback train subtracting both station transfer and personal buffers, dispatches real Amazon SNS email alerts (`fogline-alerts`), prevents spam via per-cycle DynamoDB conditional locks and a `10/hr` cap, overlays live Open-Meteo visibility (`CC BY 4.0`), and isolates CloudWatch/SQS DLQ alarms onto `fogline-ops-alerts`.

---

## 400-Word Description
### Problem: Broken-Journey Connection Blindness
Long-distance rail travel across North and East India frequently requires passengers to piece together two independent bookings across hub junctions (`BBS → HWH → NDLS`, `HWH → CNB → NDLS`, `LKO → MB → DEC`). When winter fog pushes Leg 1 past schedule, plain delay notifications only report how late the first train is running—they do not compute whether your second independent ticket is still makeable after station transfer walking time and a personal buffer, or which next train remains viable.

### Event-Driven Architecture & Deterministic Risk Math
Fogline models each corridor with a transparent deterministic pipeline rather than an opaque prediction box:
1. **Risk Calculation (`src/lib/risk-engine.ts`):** Computes `effectiveBufferMin = (leg2ScheduledDep - (leg1ScheduledArr + currentDelayMin)) - stationTransferMin` and `netMarginMin = effectiveBufferMin - personalBufferMin`. Classification is threshold-driven (`SAFE >= 20m`, `WATCH 0..19m`, `MISS_LIKELY < 0m`), alongside a sigmoid risk indicator scaled by assumed corridor fog multipliers.
2. **Earliest Viable Recovery (`selectEarliestFallbackTrain`):** On `MISS_LIKELY`, selects the first Leg 2 candidate departing at least `stationTransferMin + 15m` after projected arrival, presenting net margin with personal buffer subtracted, one-click `.ics` calendar export, and localized English / हिन्दी / ଓଡ଼ିଆ alert text.
3. **Serverless Execution & Durability (`amplify/backend.ts`):** Every 5 minutes, EventBridge triggers `risk-evaluator` Lambda, emitting CloudWatch Embedded Metric Format (`MaxTripStalenessSeconds`). Trip states, the server-side scenario anchor (`config#scenario-anchor`), durable `sentAlerts` receipts (never evicted by the 12-entry `auditTrail` rotation), per-journey-cycle `PutCommand` locks (`dedupe#<tripId>#<IST-date>#bucket-<n>`), and the atomic `10/hr` SNS publish cap live in DynamoDB `FoglineTrips`.
4. **Honest Telemetry & Safety Boundaries:** Junction weather visibility and humidity come live from Open-Meteo (`Live now`), clearly separated from fixed-cycle `Scenario fog event at HH:MM IST (not now)` delay replays and `approximate` timetables (`docs/TIMETABLES.md`). Read-only `/judge` and `/evidence` pages let judges verify math, alarms, and test results (`60 / 60` passing across `14` Vitest suites) without consuming quotas or secrets.

---

## AWS Services & Why Each Was Chosen

| Service | Resource / Role | Why This Service |
| :--- | :--- | :--- |
| **AWS Amplify Hosting (`WEB_COMPUTE`)** | Next.js 15 App Router SSR & API routes | Zero-server hosting with branch CI/CD and least-privilege `FoglineAmplifyComputeRole` SSR credentials. |
| **Amazon DynamoDB** | `FoglineTrips` (`PAY_PER_REQUEST`) | Single-digit-ms persistence for trips, scenario anchors, durable `sentAlerts`, per-cycle conditional locks, and the `10/hr` SNS cap with zero idle cost. |
| **Amazon EventBridge** | `fogline-5min-fog-poll` (`rate(5 minutes)`) | Managed serverless cron with built-in retries (`retryAttempts: 2`) and DLQ routing for failed scheduled triggers. |
| **AWS Lambda** | `risk-evaluator` | Scales to zero between 5-minute scans, evaluates connection margins centrally, and emits EMF staleness metrics to CloudWatch. |
| **Amazon SQS** | `fogline-evaluator-dlq` (`14d` retention) | Guarantees no silent dropped failures from EventBridge delivery errors or async Lambda `onFailure` events. |
| **Amazon SNS** | `fogline-alerts` & `fogline-ops-alerts` | Decouples passenger disruption emails (`snsMessageId` receipts) cleanly from infrastructure alarm notifications. |
| **Amazon CloudWatch** | `fogline-stale-evaluations`, `fogline-evaluator-errors`, `fogline-evaluator-dlq-depth` | Alerts operators when evaluations stall (`> 600s`, `BREACHING`), Lambda throws, or failed jobs land in the DLQ. |

---

## What Is Real vs. Simulated
- **Real:** Amplify SSR + API routes in `ap-southeast-2`, DynamoDB `FoglineTrips` persistence & conditional locks, EventBridge 5-minute schedule, Lambda `risk-evaluator` runs + EMF metrics, real Amazon SNS emails returning `snsMessageId`, SQS DLQ & CloudWatch alarms, and live Open-Meteo visibility/humidity (`5m` cache, `"Live weather unavailable"` fallback on error).
- **Simulated / Approximate:** Train running delays and fog escalation replay (NTES lacks a public API, modeled via signed `POST /api/webhook` and replay buttons), deterministic `+30m / +60m / +90m` delay heuristics (`src/lib/fog-forecast.ts`), and `approximate` train timetables (`docs/TIMETABLES.md`).

---

## Security & Reliability Choices
- **Fail-Closed External Ingestion:** `POST /api/webhook` and `/api/ingest/webhook` enforce `HMAC-SHA256` `X-Fogline-Signature` (`crypto.timingSafeEqual`) and reject unsigned requests or missing `WEBHOOK_SECRET` with HTTP `401`.
- **Abuse Friction vs. Real Cost Boundary:** UI trigger routes (`/api/poll`, `/api/simulate`, `/api/reanchor`, `POST /api/trips`) enforce SSR-minted 30m `X-Fogline-Ui-Token` + `8 req/min` DynamoDB counters (`429` + `Retry-After` + `resetAt`). Because public viewers can fetch fresh page-load tokens, this is documented honestly as **abuse friction, not authentication**—the real spam/cost barrier is the global `10/hr` DynamoDB SNS cap and per-cycle dedupe locks.
- **Sanitized Public Read API:** `GET /api/trips`, `GET /api/health`, `/judge`, and `/evidence` expose zero ARNs, AWS account identifiers, recipient emails, or internal diagnostics.
- **Lifecycle Safety:** `POST /api/reanchor` cannot publish to SNS and never clears `sentAlerts`, `alertLog`, or `alertCount`; once Leg 1 arrives at the junction (`Leg 1 arrived; connection window closed`), connection alerts stop automatically.

---

## What We Would Do With More Time
1. **Licensed live rail telemetry adapter:** Swap the signed generic webhook simulation layer for an authorized Indian Railways / commercial running-status feed through the same ingestion interface.
2. **Historical delay calibration:** Calibrate the assumed corridor multipliers (`MB 1.30x`, `CNB 1.25x`, `HWH 1.12x`) and heuristic forecast rates against multi-winter fog delay datasets.
3. **Mumbai (`ap-south-1`) migration:** Deploy the full Amplify Gen 2 stack in `ap-south-1` for Indian data residency and lower regional latency.
4. **TRAI DLT-compliant SMS & WhatsApp dispatch:** Complete entity/template DLT registration in India so localized English/हिन्दी/ଓଡ଼ିଆ alerts deliver over SMS/WhatsApp alongside email.
5. **Cognito per-user journeys & DynamoDB scale keys:** Add Amazon Cognito user accounts, DynamoDB TTL on `expiresAt`, and GSI partitioning to replace table scans at scale.

---

## Judge FAQ

- **Is the data real?**  
  Weather visibility/humidity (`Open-Meteo`) and all AWS execution (Amplify SSR, DynamoDB writes/locks, EventBridge 5m cron, Lambda invocations, real SNS email `snsMessageId`, CloudWatch alarms) are real and live. Train delays and timetable clocks are simulated/approximate scenario data because Indian Railways NTES does not expose a public live API.
- **How do you avoid alert spam?**  
  Three layers: (1) threshold transitions (`SAFE/WATCH -> MISS_LIKELY`) plus a `>= 30m` worsening gate that cuts off once Leg 1 arrives; (2) per-journey-cycle DynamoDB `PutCommand` conditional locks (`dedupe#<tripId>#<IST-date>#bucket-<n>`) so repeated 5-minute polls return `ConditionalCheckFailedException` cleanly; and (3) a global durable `10/hr` DynamoDB SNS cap (`sns-cap#YYYY-MM-DDTHH`).
- **What if SNS or Lambda fails?**  
  EventBridge retries delivery twice (`retryAttempts: 2`), failed async Lambda runs route via `onFailure` to SQS `fogline-evaluator-dlq`, CloudWatch alarms (`fogline-evaluator-errors`, `fogline-evaluator-dlq-depth`, `fogline-stale-evaluations` `> 600s` `BREACHING`) fire to the isolated `fogline-ops-alerts` topic, and the Open-Meteo client falls back cleanly to `"Live weather unavailable"` on timeout.
- **Why a heuristic and not ML?**  
  Without an authorized historical winter delay dataset in this sandbox, an ML model would be uncalibrated black-box guesswork. A deterministic formula guarantees reproducible margins (`SAFE >= 20`, `WATCH 0..19`, `MISS_LIKELY < 0`), unit-tested boundaries, and transparent reasoning passengers can inspect line-by-line on `/judge`.
- **What does it cost at 10,000 corridors?**  
  Sandbox traffic stays at `$0.00/mo` under AWS Free Tier; at 10,000 monitored corridors/month, serverless usage estimates **`$6–$14 / month`** (DynamoDB `approx. 8.6M` ops `approx. $2.50`, Lambda `approx. $1.50`, SNS `approx. $0.50–$2.00`, plus Amplify SSR), with line-item assumptions documented in [ARCHITECTURE-AND-COSTS.md](./ARCHITECTURE-AND-COSTS.md).
- **Why is the region Sydney (`ap-southeast-2`)?**  
  The Amplify Gen 2 hackathon sandbox was provisioned in `ap-southeast-2`; migrating the CDK/Amplify deployment to `ap-south-1` (Mumbai) is a single-region redeployment step on our production roadmap.
