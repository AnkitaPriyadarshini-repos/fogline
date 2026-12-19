# FOGLINE — Event-Driven Winter Fog Delay Engine for Indian Railways

> **One-line pitch:** Fogline continuously monitors multi-leg Indian Railways winter fog corridors via AWS EventBridge, Lambda, DynamoDB, and SNS—predicting missed connections before passengers reach the junction and auto-selecting the earliest viable fallback train without alert spam.

### Live Demo
- **Live App (AWS Amplify):** https://main.dy3m6l0h1cobn.amplifyapp.com
- **Demo Video (<3 min):** `[ADD_YOUTUBE_URL_AFTER_RECORDING]`

### Verify in 60 Seconds
- **Inspect live AWS state (`GET /api/trips`):** Confirm `mode: "AWS LIVE"`, `region: "ap-southeast-2"`, `count: 3`, `lastAwsError: null`, and live `OPEN-METEO` junction visibility readings (`MB`, `CNB`, `HWH`).
- **Trigger `+45m` or `Replay Fog Surge`:** Watch the live **Execution Trace** strip appear with the correlation `Event ID`, `DynamoDB FoglineTrips` write timestamp, measured `Lambda` duration (ms), conditional dedupe lock result (`SENT · conditional write acquired` vs. `DEDUPLICATED — ConditionalCheckFailedException`), and real Amazon `SNS MessageId`.
- **Open `Architecture` & `Alerts`:** Review the `ap-southeast-2` → `ap-south-1` + TRAI DLT engineering rationale, deterministic forecast math, and localized `English / हिन्दी / ଓଡ଼ିଆ` alerts with `SNS MessageId`.

### Judges' Fast Verification (`ap-southeast-2`)
Verify live AWS persistence, NTES webhook ingestion, and IRCTC PNR parsing directly against the deployed endpoint:

```bash
# 1. Verify AWS LIVE DynamoDB state & runtime diagnostics
curl -s https://main.dy3m6l0h1cobn.amplifyapp.com/api/trips

# 2. Fire a live NTES fog webhook (+55m delay, 65m scenario fog at HWH)
curl -s -X POST https://main.dy3m6l0h1cobn.amplifyapp.com/api/webhook \
  -H "Content-Type: application/json" \
  -d '{"trainNo":"12278","stationCode":"HWH","delayMin":55,"visibilityMeters":65,"source":"NTES"}'

# 2b. Production HMAC-SHA256 verification test (after setting WEBHOOK_SECRET in Amplify Console env vars)
BODY='{"trainNo":"12278","stationCode":"HWH","delayMin":55,"visibilityMeters":65,"source":"NTES"}'
# Expect 401 Unauthorized (missing or bad X-Fogline-Signature):
curl -i -s -X POST https://main.dy3m6l0h1cobn.amplifyapp.com/api/webhook \
  -H "Content-Type: application/json" \
  -H "X-Fogline-Signature: sha256=invalid" \
  -d "$BODY"
# Expect 200 OK (valid X-Fogline-Signature HMAC-SHA256):
SIG=$(printf '%s' "$BODY" | openssl dgst -sha256 -hmac "$WEBHOOK_SECRET" | awk '{print $NF}')
curl -i -s -X POST https://main.dy3m6l0h1cobn.amplifyapp.com/api/webhook \
  -H "Content-Type: application/json" \
  -H "X-Fogline-Signature: sha256=$SIG" \
  -d "$BODY"

# 3. Parse an IRCTC PNR SMS into a structured 2-leg corridor
curl -s -X POST https://main.dy3m6l0h1cobn.amplifyapp.com/api/trips/parse-pnr \
  -H "Content-Type: application/json" \
  -d '{"text":"IRCTC PNR:2419857310 | Leg1: 12393 Sampoorna Kranti PNBE-CNB Dep 19-Dec 19:25 Arr 20-Dec 02:20 | Leg2: 12003 Swarna Shatabdi CNB-NDLS Dep 20-Dec 03:35 Arr 20-Dec 09:40"}'
```

#### AWS Proof & Test Summary
| Component | Live Resource / Verification | Status |
| :--- | :--- | :--- |
| **Amplify SSR (`WEB_COMPUTE`)** | `dy3m6l0h1cobn` (`ap-southeast-2`, `main` branch) | Live (`AWS LIVE`) |
| **Amazon DynamoDB** | `FoglineTrips` (`PAY_PER_REQUEST`, seeded & persisted) | Verified |
| **AWS Lambda** | `risk-evaluator` (`amplify-dy3m6l0h1cobn-mai-riskevaluatorlambdaFAB0A-sk7zzjnC7Sd2`) | Verified |
| **Amazon EventBridge** | `fogline-5min-fog-poll` (`rate(5 minutes)`, `ENABLED`) | Verified |
| **Amazon SNS** | `fogline-alerts` (deduplicated transitions & ≥30m escalations) | Verified & Subscribed |
| **Least-Privilege IAM** | `FoglineAmplifyComputeRole` (`FoglineSSRPolicy` scoped to table, Lambda, topic) | Attached |
| **Unit Tests (`Vitest`)** | `risk-engine.test.ts` (11), `fog-forecast.test.ts` (5), `fog-weather.test.ts` (4), `webhook-auth.test.ts` (3), `pnr-parser.test.ts` (2), `ics-export.test.ts` (2) | **27 / 27 Passing** |

#### Estimated Cost & Scalability (Line-Item Math: 1,000 Trips / Month)
- **AWS Free Tier (Hackathon / Demo Scale):** **\$0.00 / month** (8,640 EventBridge invocations/month, DynamoDB on-demand within 25 GB / 200M requests free tier, SNS email within 1,000 free notifications).
- **Per 1,000 Monitored Trips / Month (`approx. \$0.85–\$1.50 / month`):**

| Service | Usage Assumptions (1,000 Active Trips / Month) | Estimated Monthly Cost |
| :--- | :--- | :--- |
| **AWS Lambda (`risk-evaluator`)** | 8,640 EventBridge 5-min scans + webhook triggers at 256 MB / approx. 300ms | **approx. \$0.05 – \$0.15** |
| **Amazon DynamoDB (`FoglineTrips`)** | `PAY_PER_REQUEST` on-demand reads, state writes & conditional dedupe locks (`approx. 900K` ops) | **approx. \$0.45 – \$0.80** |
| **Amazon SNS (`fogline-alerts`)** | Deduplicated email alerts (`approx. 2K–5K` publishes @ \$0.00002/email after free tier) | **approx. \$0.00 – \$0.10** |
| **AWS Amplify SSR (`WEB_COMPUTE`)** | Lightweight Next.js SSR & API route compute (scales with console visits) | **approx. \$0.35 – \$0.45** |
| **Open-Meteo Fog Visibility API** | Keyless weather feed for `MB`, `CNB`, `HWH` (5-minute cache; CC BY 4.0 non-commercial use) | **\$0.00** |
| **Total (1,000 Trips / Month)** | Serverless on-demand scale, zero idle cluster cost | **approx. \$0.85 – \$1.50 / mo** |

- **10,000 Active Winter Corridors (30-Day Fog Season):** \$6–\$14 / month estimated total — DynamoDB `PAY_PER_REQUEST` (approx. 8.6M reads + writes, approx. \$2.50), Lambda `risk-evaluator` (approx. 8,640 batch scans or sharded invocations, approx. \$1.50), EventBridge scheduled rule (\$0.00), SNS email alerts (approx. \$0.50–\$2.00 depending on alert volume), and Amplify SSR compute usage.

#### Telemetry Honesty, Forecast Methodology & Attribution
- **Honest Data Boundary (`LIVE` vs `SCENARIO`):** **Backend:** Live AWS (`Amplify SSR`, `DynamoDB FoglineTrips` with conditional dedupe locks, `EventBridge`, `Lambda risk-evaluator`, `Amazon SNS` with real `MessageId` receipts). **LIVE Weather:** Open-Meteo real-time junction visibility & humidity (`MB`, `CNB`, `HWH`, 5m cache, simulated fallback). **SCENARIO Train Delays:** Replayable fog delay & train telemetry via presets and `POST /api/webhook`, clearly separated from live Open-Meteo conditions on every card.
- **Open-Meteo Attribution (CC BY 4.0):** Weather visibility data by [Open-Meteo.com](https://open-meteo.com/) (CC BY 4.0 — non-commercial hackathon use; production requires a commercial plan or IMD/METAR feed).
- **Region & India DLT Compliance:** Hackathon sandbox runs in **`ap-southeast-2` (Sydney)**; Indian production deployment targets **`ap-south-1` (Mumbai)** for data residency and &lt;25ms latency, using Email / Push / WhatsApp where commercial Indian SMS requires **TRAI DLT** registration.
- **Forecast Methodology (`src/lib/fog-forecast.ts`):** Deterministic heuristic (not black-box ML): `addedDelay = round(visibilitySlipRate * corridorVolatility * escalationFactor)` where visibility bands (`≤75m` = 14m/30m, `≤220m` = 7m/30m, `&gt;220m` = 2m/30m) multiply against corridor Dec–Jan volatility (`MB` 1.30×, `CNB/LKO/NDLS` 1.25×, `HWH` 1.12×) across `1.0×` (`+30m`), `2.1×` (`+60m`), and `3.25×` (`+90m`).
- **Already Implemented Security & Resilience:**
  - **HMAC-SHA256 Webhook Auth (`POST /api/webhook` & `/api/ingest/webhook`):** `X-Fogline-Signature` timing-safe verification via `crypto.timingSafeEqual` when `WEBHOOK_SECRET` is configured (explicitly tagged `sandbox-open` when unset).
  - **Durable Conditional DynamoDB Deduplication:** Atomic lock items in `FoglineTrips` via `ConditionExpression: attribute_not_exists(id) OR expiresAt < :nowSec` surfacing `ConditionalCheckFailedException` cleanly.
  - **Least-Privilege IAM:** `FoglineAmplifyComputeRole` (`FoglineSSRPolicy` scoped strictly to `FoglineTrips`, `risk-evaluator`, and `fogline-alerts`).
- **Production Next Steps:**
  - **Residency & Identity:** Migrate stack to `ap-south-1` (Mumbai) with Amazon Cognito per-user trip isolation.
  - **Edge Protection & Observability:** Add API Gateway per-client rate throttling, SQS Dead-Letter Queue (DLQ) for failed async Lambda/SNS deliveries, and CloudWatch Alarms on error/DLQ metrics.

![Fogline Command Board Screenshot](./docs/screenshot.png)

---

## Why Fogline?

During December–January dense fog across North and East India (`CNB`, `MB`, `LKO`, `NDLS`, `HWH`), first-leg express trains routinely slip 30–180 minutes. Passengers with connecting journeys discover missed transfers too late at the junction platform.

**Fogline** replaces reactive guesswork with a deterministic, transparent, event-driven 2026 railway intelligence console:

- **Midnight Rail Design System (`Inter` + `JetBrains Mono`):**
  - **Canvas & Surfaces:** Cool slate-ivory `#F4F6F9` canvas with subtle atmospheric fog mist gradient, crisp `#FFFFFF` elevated cards (`#E2E8F0` borders), and a Midnight Rail `#0B1220` hero header with frosted glass telemetry pills.
  - **Semantic Accents:** Emerald `#059669` (`SAFE`), Warm Amber `#D97706` (`WATCH`), Signal Crimson `#DC2626` (`MISS_LIKELY`), Electric Indigo `#4F46E5` (Fallback/Recovery trains), and AWS Amber `#F59E0B` (telemetry micro-badges).
- **Interactive Horizontal Journey Progress & Transfer Bar:** Visualizes Leg 1 → Junction Transfer node (with a pulsing fog halo when delayed) → Leg 2, alongside a color-shaded buffer gap bar.
- **Live Search, Filters & Fog Severity Pills:** Instant search by train number, train name, or station code (`HWH`, `CNB`, `NDLS`), status filter pills, and corridor fog severity pills (`Dense Fog · CNB`, `Moderate Fog · HWH`).
- **Manual EventBridge Scan (`POST /api/poll`):** One-click **"Check All via EventBridge"** header trigger that evaluates all monitored corridors via `risk-evaluator`, appends live audit events, and suppresses duplicate alerts.
- **Pre-Loaded Winter Fog Corridors:** `BBS → HWH → NDLS` (`SAFE`), `HWH → CNB → NDLS` (`WATCH`), and `LKO → MB → DEC` (`MISS_LIKELY` with Electric Indigo recovery panel active).
- **Transparent Risk Math:**
  ```text
  effectiveBufferMin = (leg2ScheduledDep - (leg1ScheduledArr + currentDelayMin)) - stationTransferMin
  netMarginMin       = effectiveBufferMin - personalBufferMin
  status             = SAFE (netMarginMin >= 20) | WATCH (0 <= netMarginMin < 20) | MISS_LIKELY (netMarginMin < 0)
  ```
- **Fail-Safe Alert Deduplication:** Dispatches Amazon SNS alerts **only** on transition into `MISS_LIKELY` or when fog delay worsens by `>= 30m` after the last alert.
- **Earliest Viable Fallback Picker:** Automatically selects the earliest Leg 2 fallback departure satisfying `>= stationTransferMin + 15m` post-arrival.

---

## Roadmap & Implemented Capabilities

- **Live NTES / RailYatri / IMD Webhook Ingestion (`POST /api/webhook` & `POST /api/ingest/webhook`):** Ingests external train delay & visibility telemetry (`{ trainNo, stationCode, delayMin, visibilityMeters, source }`) with `X-Fogline-Signature` HMAC-SHA256 verification (`crypto.timingSafeEqual`), matches the live corridor in DynamoDB `FoglineTrips`, runs conditional DynamoDB deduplication & SNS evaluation, and tags the audit trail. Includes a one-click **Webhook** modal in the header.
- **Regional Multi-Channel Alerts (Email / SMS / WhatsApp):** Alert Dispatch Drawer lets operators preview localized `MISS_LIKELY` alerts in **English**, **हिन्दी (Hindi)**, and **ଓଡ଼ିଆ (Odia)** across **Email (AWS SNS)**, **SMS**, and **WhatsApp** while live email dispatches continue via Amazon SNS (`fogline-alerts`).
- **Live Open-Meteo Visibility + Fog Forecasting (`src/lib/fog-weather.ts` & `src/lib/fog-forecast.ts`):** Fetches live visibility & relative humidity from Open-Meteo (`MB`, `CNB`, `HWH` with 5-minute cache & 3s timeout fallback) and layers corridor Dec–Jan volatility to display `+30m / +60m / +90m` projected delays directly on every corridor card.
- **One-Click PNR / SMS Auto-Import (`POST /api/trips/parse-pnr`):** Parses pasted IRCTC PNR SMS booking text to extract two-leg train numbers, station codes, IST schedules, and recommended transfer buffers directly inside the `+ Add Trip` modal.

---

## AWS Event-Driven Architecture

```text
+--------------------+      HTTPS      +--------------------------------+
|  Next.js App       | <-------------> |  Next.js API Routes            |
|  (AWS Amplify SSR) |                 |  GET/POST /api/trips           |
+--------------------+                 |  POST     /api/trips/parse-pnr |
                                       |  POST     /api/simulate        |
+--------------------+   Webhook JSON  |  POST     /api/poll            |
|  NTES / RailYatri  | --------------> |  POST     /api/ingest/webhook  |
|  / IMD Telemetry   |                 +---------------+----------------+
+--------------------+                                 |
                                                       v
+--------------------+     5m Cron     +---------------+----------------+     Publish     +-------------------+
|  Amazon            | --------------> |  AWS Lambda                    | --------------> |  Amazon SNS       |
|  EventBridge       |  (or /api/poll) |  risk-evaluator                |   (Deduped)     |  fogline-alerts   |
+--------------------+                 +---------------+----------------+                 +-------------------+
                                                       |
                                                       v
                                       +---------------+----------------+
                                       |  Amazon DynamoDB               |
                                       |  FoglineTrips                  |
                                       +--------------------------------+
```

```mermaid
flowchart LR
    UI["Next.js Console (Amplify)"] --> API["API Routes (/api/trips, /parse-pnr, /simulate, /poll, /ingest/webhook)"]
    WH["NTES / RailYatri / IMD Webhook"] --> API
    API --> DDB[("DynamoDB: FoglineTrips")]
    EB["EventBridge Rule (rate: 5 minutes)"] --> LAMBDA["Lambda: risk-evaluator"]
    API -.->|"Simulation & Manual Poll"| LAMBDA
    LAMBDA --> DDB
    LAMBDA -->|"Transition to MISS_LIKELY or +30m worsening"| SNS["SNS Topic: fogline-alerts"]
```

---

## Local Development Setup

### Prerequisites
- Node.js `>= 20` (tested on `v22.x`)
- `npm` `>= 10`

### 1. Install dependencies & run unit tests
```bash
npm ci
npm test
```

### 2. Run locally (Simulation Fallback Mode)
Without AWS credentials, `src/lib/store.ts` automatically runs in **SIMULATION FALLBACK** mode with deterministic in-memory state and identical risk/deduplication math:
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000).

### 3. Production build check
```bash
npm run lint
npm run build
```

---

## AWS Amplify Gen 2 Deployment (`ap-southeast-2`)

### 1. Configure AWS CLI / CloudShell credentials
```bash
aws configure set region ap-southeast-2
```

### 2. Spin up an Amplify Gen 2 sandbox (for live testing)
```bash
npx ampx sandbox
```
This provisions:
- **DynamoDB Table:** `FoglineTrips`
- **Lambda Function:** `risk-evaluator`
- **EventBridge Rule:** `fogline-5min-fog-poll` (`rate(5 minutes)`)
- **SNS Topic:** `fogline-alerts`
- Generates `amplify_outputs.json`, which `src/lib/store.ts` reads automatically to switch the header indicator to **`AWS LIVE`**.

### 3. Subscribe an email endpoint to `fogline-alerts`
```bash
aws sns subscribe \
  --region ap-southeast-2 \
  --topic-arn "<foglineAlertsTopicArn from amplify_outputs.json>" \
  --protocol email \
  --notification-endpoint "your-email@example.com"
```
Confirm the subscription email from AWS SNS, then trigger a `+45m` delay simulation in the Fogline UI to receive a live SNS email alert.

### 4. Deploy to AWS Amplify Hosting
1. Push this repository to GitHub (`https://github.com/AnkitaPriyadarshini-repos/fogline.git`).
2. In **AWS Amplify Console (`ap-southeast-2`)**, choose **Create new app → Host web app → GitHub**.
3. Amplify automatically detects `amplify.yml` (`ampx pipeline-deploy` + `next build`) and deploys both the serverless event-driven backend and the Next.js App Router frontend.
4. Set environment variables in Amplify Hosting if needed:
   - `FOGLINE_AWS_REGION=ap-southeast-2`
   - `FOGLINE_FORCE_AWS_LIVE=true`
