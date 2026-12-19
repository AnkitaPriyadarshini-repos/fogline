# FOGLINE — Event-Driven Winter Fog Delay Engine for Connecting Trains

> **One-line pitch:** Fogline monitors multi-leg railway winter fog corridors on AWS (Amplify, EventBridge, Lambda, DynamoDB, SNS)—computing transfer risk deterministically, recommending the earliest viable fallback train, and suppressing duplicate alerts via conditional DynamoDB locks.

### Live Demo
- **Live App (AWS Amplify):** https://main.dy3m6l0h1cobn.amplifyapp.com
- **Demo Video (<3 min):** `[ADD_YOUTUBE_URL_AFTER_RECORDING]`

### Verify in 60 Seconds
- **Inspect live AWS state (`GET /api/trips`):** Confirm `mode: "AWS LIVE"`, `region: "ap-southeast-2"`, `count: 3`, `lastAwsError: null`, and live `OPEN-METEO` junction visibility readings (`MB`, `CNB`, `HWH`).
- **Trigger `+45m` or `Replay Fog Surge`:** Watch the **Execution Trace** strip display the correlation `Event ID`, `DynamoDB FoglineTrips` write timestamp, measured `Lambda` duration (ms), conditional dedupe lock result (`SENT · conditional write acquired` vs. `DEDUPLICATED — ConditionalCheckFailedException`), and real Amazon `SNS MessageId`.
- **Open `Architecture` & `Alerts`:** Review the `ap-southeast-2` → `ap-south-1` + TRAI DLT engineering rationale, deterministic heuristic math, and localized `English / हिन्दी / ଓଡ଼ିଆ` alerts with `SNS MessageId`.

---

## AWS Event-Driven Architecture

```text
+--------------------+      HTTPS      +------------------------------------+
|  Next.js App       | <-------------> |  Next.js API Routes                |
|  (AWS Amplify SSR) |                 |  GET      /api/health              |
+--------------------+                 |  GET/POST /api/trips               |
+--------------------+                 |  POST     /api/trips/parse-pnr     |
                                       |  POST     /api/simulate            |
+--------------------+   Signed JSON   |  POST     /api/poll                |
|  Signed Webhook    | --------------> |  POST     /api/webhook             |
|  (HMAC-SHA256)     |   (Fail-closed) |  POST     /api/ingest/webhook      |
+--------------------+                 +-----------------+------------------+
                                                         |
                                                         v
+--------------------+     5m Cron     +-----------------+------------------+     Publish     +-------------------+
|  Amazon            | --------------> |  AWS Lambda                        | --------------> |  Amazon SNS       |
|  EventBridge       |  (or /api/poll) |  risk-evaluator                    |   (Deduped)     |  fogline-alerts   |
+--------------------+                 +--------+--------+------------------+                 +---------+---------+
                                                |        |                                              ^
                                    Retries=2 / |        | Read / Write                                 |
                                    DLQ Target  v        v                                              |
+--------------------+                 +--------+--------+------------------+   CloudWatch Alarms       |
|  SQS Dead-Letter   | <-------------- |  Amazon DynamoDB                   | --------------------------+
|  fogline-evaluator |                 |  FoglineTrips (trips + dedupe lock)| (stale evals & DLQ depth)
+--------------------+                 +------------------------------------+
```

```mermaid
flowchart LR
    UI["Next.js Console (Amplify)"] --> API["API Routes (/api/trips, /parse-pnr, /simulate, /poll, /webhook)"]
    WH["Signed Generic Webhook (HMAC-SHA256)"] --> API
    API --> DDB[("DynamoDB: FoglineTrips")]
    EB["EventBridge Rule (rate: 5 minutes)"] --> LAMBDA["Lambda: risk-evaluator"]
    API -.->|"Simulation & Manual Poll"| LAMBDA
    LAMBDA --> DDB
    LAMBDA -->|"Transition to MISS_LIKELY or +30m worsening"| SNS["SNS Topic: fogline-alerts"]
```

![Fogline Command Board Screenshot](./docs/screenshot.png)

---

### Judges' Fast Verification (`ap-southeast-2`)
> **Region Rationale (`ap-southeast-2` vs. `ap-south-1`):** Sandbox resources run in `ap-southeast-2` (Sydney) where the Amplify Gen 2 stack was provisioned; production Indian deployment targets `ap-south-1` (Mumbai) for Indian data residency and lower regional latency, with Email / Push / WhatsApp notifications where Indian SMS requires TRAI DLT registration.

```bash
# 1. Verify safe health check & AWS LIVE DynamoDB state (no ARNs, account IDs, or emails leaked)
curl -s https://main.dy3m6l0h1cobn.amplifyapp.com/api/health
curl -s https://main.dy3m6l0h1cobn.amplifyapp.com/api/trips

# 2. Verify mutating endpoints fail closed with 401 Unauthorized when unsigned
curl -i -s -X POST https://main.dy3m6l0h1cobn.amplifyapp.com/api/poll
curl -i -s -X POST https://main.dy3m6l0h1cobn.amplifyapp.com/api/simulate \
  -H "Content-Type: application/json" \
  -d '{"tripId":"trip-bbs-hwh-ndls","deltaMin":45}'

# 2b. Interactive live AWS simulation (zero secret needed in browser UI) or signed HMAC-SHA256 curl:
# In the browser console: click "+45m" or "Replay Fog Surge" -> inspects ExecutionTrace & real SNS MessageId -> click "Reset".
# Via curl with WEBHOOK_SECRET configured:
BODY='{"trainNo":"12278","stationCode":"HWH","delayMin":55,"visibilityMeters":65,"source":"NTES"}'
SIG=$(printf '%s' "$BODY" | openssl dgst -sha256 -hmac "$WEBHOOK_SECRET" | awk '{print $NF}')
curl -i -s -X POST https://main.dy3m6l0h1cobn.amplifyapp.com/api/webhook \
  -H "Content-Type: application/json" \
  -H "X-Fogline-Signature: sha256=$SIG" \
  -d "$BODY"

# 3. Booking-text parser (two-leg sample format)
curl -s -X POST https://main.dy3m6l0h1cobn.amplifyapp.com/api/trips/parse-pnr \
  -H "Content-Type: application/json" \
  -d '{"text":"IRCTC PNR:2419857310 | Leg1: 12393 Sampoorna Kranti PNBE-CNB Dep 19-Dec 19:25 Arr 20-Dec 02:20 | Leg2: 12033 Kanpur Shatabdi CNB-NDLS Dep 20-Dec 06:00 Arr 20-Dec 11:20"}'
```

#### AWS Proof & Test Summary
| Component | Live Resource / Verification | Status |
| :--- | :--- | :--- |
| **Amplify SSR (`WEB_COMPUTE`)** | `dy3m6l0h1cobn` (`ap-southeast-2`, `main` branch, `WEBHOOK_SECRET` set) | Live (`AWS LIVE`) |
| **Amazon DynamoDB** | `FoglineTrips` (`PAY_PER_REQUEST`, seeded trips + conditional dedupe locks) | Verified |
| **AWS Lambda** | `risk-evaluator` (invoked by EventBridge & console, updates `lastEvaluatedAt`) | Verified |
| **Amazon EventBridge + SQS DLQ** | `fogline-5min-fog-poll` (`rate(5 minutes)`) → `fogline-evaluator-dlq` (2 retries, 14d DLQ) | Verified |
| **CloudWatch Alarms** | `fogline-stale-evaluations` (15m zero-invocation alarm) & `fogline-evaluator-dlq-depth` | Configured |
| **Amazon SNS** | `fogline-alerts` (real `MessageId` receipts, deduplicated transitions & ≥30m escalations) | Verified & Subscribed |
| **Least-Privilege IAM** | `FoglineAmplifyComputeRole` (`FoglineSSRPolicy` scoped to table, Lambda, topic) | Attached |
| **Unit Tests (`Vitest`)** | `risk-engine` (11), `fog-forecast` (5), `webhook-auth` (5), `fog-weather` (4), `auth-routes` (4), `dedupe-lock` (4), `store-durability` (3), `pnr-parser` (2), `ics-export` (2) | **40 / 40 Passing** |

---

## Core Capabilities

- **Transparent Risk & Recovery Math (`src/lib/risk-engine.ts`):**
  ```text
  effectiveBufferMin = (leg2ScheduledDep - (leg1ScheduledArr + currentDelayMin)) - stationTransferMin
  netMarginMin       = effectiveBufferMin - personalBufferMin
  status             = SAFE (netMarginMin >= 20) | WATCH (0 <= netMarginMin < 20) | MISS_LIKELY (netMarginMin < 0)
  ```
  Fallback recovery options subtract both `stationTransferMin` and `personalBufferMin` uniformly (satisfying `>= stationTransferMin + 15m` post-arrival).
- **Fail-Closed Auth, Rate Limiting & Publish Cap (`src/lib/webhook-auth.ts`, `src/lib/rate-limit.ts`, `src/lib/dedupe-lock.ts`):** Enforces `X-Fogline-Signature` HMAC-SHA256 verification via `crypto.timingSafeEqual` and rotating 30m SSR-minted `X-Fogline-Ui-Token` on UI actions (`401 Unauthorized` when unsigned), throttles bursts via durable DynamoDB-backed rate limiting (`429 Too Many Requests` > 8 req/min UI / > 20 req/min webhook), and caps SNS email dispatches at `10/hr` durably in DynamoDB.
- **Durable Alert History & Conditional DynamoDB Deduplication (`src/lib/store.ts`, `src/lib/dedupe-lock.ts`):** Stores `sentAlerts` and `lastSnsMessageId` durably on `TripRecord` (never evicted by the 12-entry `auditTrail` cap and preserved across resets while clearing dedupe locks), and acquires atomic alert locks in `FoglineTrips` via `PutCommand` (`ConditionExpression: attribute_not_exists(id) OR expiresAt < :nowSec`).
- **Live Open-Meteo Visibility + Fog Heuristic Projection (`src/lib/fog-weather.ts` & `src/lib/fog-forecast.ts`):** Fetches live visibility & humidity from Open-Meteo (`MB`, `CNB`, `HWH`, 5m cache, 3s timeout fallback) and projects `+30m / +60m / +90m` slip using a deterministic heuristic.
- **Booking-Text Parser (Two-Leg Sample Format) (`POST /api/trips/parse-pnr`):** Parses pasted two-leg itinerary text into train numbers, station codes, IST schedules, and suggested station transfer buffers inside `+ Add Trip`.
- **Traveler Recovery Tools:** One-click RFC-5545 `.ics` calendar export (`src/lib/ics-export.ts`), WhatsApp share links, and localized alert previews (`English`, `हिन्दी`, `ଓଡ଼ିଆ`).

---

## Telemetry Honesty, Forecast Methodology & Production Roadmap

- **Honest Data Boundary (`LIVE` vs. `SCENARIO`):** **Backend:** Live AWS (`Amplify SSR`, `DynamoDB FoglineTrips`, `EventBridge`, `Lambda risk-evaluator`, `Amazon SNS` with real `MessageId` receipts). **LIVE Weather:** Open-Meteo real-time junction visibility & humidity (`MB`, `CNB`, `HWH`, 5m cache, simulated fallback). **SCENARIO Timetable:** Illustrative corridor scenarios inspired by North/East India rail routes; train pairings and clock times are synthetic for replay.
- **Open-Meteo Attribution (CC BY 4.0):** Weather visibility data by [Open-Meteo.com](https://open-meteo.com/) (CC BY 4.0 — non-commercial hackathon use; production requires a commercial plan or IMD/METAR feed).
- **Region & India DLT Compliance:** Hackathon sandbox runs in **`ap-southeast-2` (Sydney)**; Indian production rollout targets **`ap-south-1` (Mumbai)** for Indian data residency and regional proximity, using Email / Push / WhatsApp where commercial Indian SMS requires **TRAI DLT** registration.
- **Forecast Methodology (`src/lib/fog-forecast.ts`):** Deterministic heuristic (not black-box ML): `addedDelay = round(visibilitySlipRate * corridorVolatility * escalationFactor)` across visibility bands (`≤75m`: 14m/30m, `≤220m`: 7m/30m, `>220m`: 2m/30m) and escalation factors (`1.0×` at `+30m`, `2.1×` at `+60m`, `3.25×` at `+90m`). The corridor volatility multipliers (`MB 1.30x`, `CNB 1.25x`, `HWH 1.12x`) are **assumed heuristic constants, to be calibrated against historical delay data**.
- **Production Next Steps:**
  - **Residency & Auth:** Migrate stack to `ap-south-1` (Mumbai) with Amazon Cognito per-user trip authorization.
  - **DynamoDB Scale:** Enable DynamoDB **TTL on `expiresAt`** (for automatic alert-lock expiry) and **GSI / Query partitioning** instead of table `Scan` operations at high scale.
  - **Observability:** CloudWatch Alarms (`fogline-stale-evaluations` & `fogline-evaluator-dlq-depth`) + SQS DLQ (`fogline-evaluator-dlq`) are deployed in `amplify/backend.ts`.

---

## Estimated Cost & Scalability (Line-Item Math: 1,000 Trips / Month)
- **AWS Free Tier (Hackathon / Demo Scale):** **\$0.00 / month** (8,640 EventBridge invocations/month, DynamoDB on-demand within 25 GB / 200M requests free tier, SNS email within 1,000 free notifications).
- **Per 1,000 Monitored Trips / Month (`approx. \$0.85–\$1.50 / month`):**

| Service | Usage Assumptions (1,000 Active Trips / Month) | Estimated Monthly Cost |
| :--- | :--- | :--- |
| **AWS Lambda (`risk-evaluator`)** | 8,640 EventBridge 5-min scans + triggers at 256 MB / approx. 300ms | **approx. \$0.05 – \$0.15** |
| **Amazon DynamoDB (`FoglineTrips`)** | `PAY_PER_REQUEST` on-demand reads, writes & conditional dedupe locks (`approx. 900K` ops) | **approx. \$0.45 – \$0.80** |
| **Amazon SNS (`fogline-alerts`)** | Deduplicated email alerts (`approx. 2K–5K` publishes @ \$0.00002/email after free tier) | **approx. \$0.00 – \$0.10** |
| **AWS Amplify SSR (`WEB_COMPUTE`)** | Next.js SSR & API route compute (scales with console traffic) | **approx. \$0.35 – \$0.45** |
| **Open-Meteo Fog Visibility API** | Keyless weather feed for `MB`, `CNB`, `HWH` (5-minute cache; CC BY 4.0 non-commercial use) | **\$0.00** |
| **Total (1,000 Trips / Month)** | Serverless on-demand scale, zero idle cluster cost | **approx. \$0.85 – \$1.50 / mo** |

- **10,000 Active Winter Corridors (30-Day Fog Season):** \$6–\$14 / month estimated total — DynamoDB `PAY_PER_REQUEST` (approx. 8.6M reads + writes, approx. \$2.50), Lambda `risk-evaluator` (approx. 8,640 batch scans or sharded invocations, approx. \$1.50), EventBridge scheduled rule (\$0.00), SNS email alerts (approx. \$0.50–\$2.00 depending on alert volume), and Amplify SSR compute usage.

---

## Local Development & AWS Amplify Gen 2 Setup

### 1. Local Setup
```bash
npm ci
npm test
npm run dev
```
Without AWS credentials, `src/lib/store.ts` falls back to deterministic in-memory state (`SIMULATION FALLBACK`) with identical risk and deduplication math.

### 2. AWS Amplify Gen 2 Deployment (`ap-southeast-2`)
```bash
aws configure set region ap-southeast-2
npx ampx sandbox
```
Subscribe an email endpoint to `fogline-alerts`:
```bash
aws sns subscribe \
  --region ap-southeast-2 \
  --topic-arn "<foglineAlertsTopicArn from amplify_outputs.json>" \
  --protocol email \
  --notification-endpoint "your-email@example.com"
```
Push to GitHub and connect the repo in **AWS Amplify Console (`ap-southeast-2`)** (`amplify.yml` handles `ampx pipeline-deploy` + `next build`). Set `FOGLINE_AWS_REGION=ap-southeast-2`, `FOGLINE_FORCE_AWS_LIVE=true`, and `WEBHOOK_SECRET=<your-hmac-secret>` in Amplify Hosting environment variables.
