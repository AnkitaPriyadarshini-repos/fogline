# FOGLINE — Event-Driven Winter Fog Delay Engine for Indian Railways

> **One-line pitch:** Fogline continuously monitors multi-leg Indian Railways winter fog corridors via AWS EventBridge, Lambda, DynamoDB, and SNS—predicting missed connections before passengers reach the junction and auto-selecting the earliest viable fallback train without alert spam.

### Live Demo
- **Live App (AWS Amplify):** https://main.dy3m6l0h1cobn.amplifyapp.com
- **Demo Video (<3 min):** `[ADD_YOUTUBE_URL_AFTER_RECORDING]`

![Fogline Command Board Screenshot Placeholder](./docs/screenshot-placeholder.png)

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

## AWS Event-Driven Architecture

```text
+--------------------+      HTTPS      +---------------------------+
|  Next.js App       | <-------------> |  Next.js API Routes       |
|  (AWS Amplify SSR) |                 |  GET/POST /api/trips      |
+--------------------+                 |  POST     /api/simulate   |
                                       |  POST     /api/poll       |
                                       +-------------+-------------+
                                                     |
                                                     v
+--------------------+     5m Cron     +-------------+-------------+     Publish     +-------------------+
|  Amazon            | --------------> |  AWS Lambda               | --------------> |  Amazon SNS       |
|  EventBridge       |  (or /api/poll) |  risk-evaluator           |   (Deduped)     |  fogline-alerts   |
+--------------------+                 +-------------+-------------+                 +-------------------+
                                                     |
                                                     v
                                       +-------------+-------------+
                                       |  Amazon DynamoDB          |
                                       |  FoglineTrips             |
                                       +---------------------------+
```

```mermaid
flowchart LR
    UI["Next.js Console (Amplify)"] --> API["API Routes (/api/trips, /api/simulate, /api/poll)"]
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
