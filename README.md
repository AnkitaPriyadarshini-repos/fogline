# FOGLINE — Event-Driven Winter Fog Delay Engine for Connecting Trains

**Fogline** monitors multi-leg Indian railway winter fog corridors on AWS (`Amplify`, `EventBridge`, `Lambda`, `DynamoDB`, `SNS`, `SQS`, `CloudWatch`)—computing transfer risk deterministically, recommending the earliest viable fallback train, and enforcing atomic DynamoDB deduplication plus a global hourly publish cap.

- **Demo Video (<3 min):** `TODO: [ADD_YOUTUBE_URL_AFTER_RECORDING]`
- **Live App (AWS Amplify):** https://main.dy3m6l0h1cobn.amplifyapp.com
- **Who is this for:** Passengers traveling on **separate tickets (broken journeys)** where the first ticket terminates at a fog-prone junction and the second is booked independently—so a missed transfer leaves the onward ticket unprotected unless you rebook or cancel in time.

![Fogline Command Board Screenshot](./docs/screenshot.png)

---

## Verify in 60 Seconds
1. Check `GET /api/health` and `GET /api/trips` to confirm `mode: "AWS LIVE"`, `region: "ap-southeast-2"`, `scenarioAnchoredAt`, `timetableBasis: "approximate"` on every trip, live `OPEN-METEO` junction readings (`MB`, `CNB`, `HWH`), and zero leaked secrets/ARNs/emails/`diagnostics`.
2. Open the dashboard and click **`+45m`** or **`Replay Fog Surge`** (`AWS Ops`) → inspect the **Execution Trace** strip (`Event ID`, `DynamoDB` write, measured `Lambda` duration, conditional lock status, and real `SNS MessageId`).
3. Confirm unsigned `POST` requests to `/api/poll`, `/api/simulate`, `/api/reanchor`, and `/api/webhook` fail closed with **`401 Unauthorized`**.

---

## AWS Event-Driven Architecture

```text
+--------------------+      HTTPS      +------------------------------------+
|  Next.js App       | <-------------> |  Next.js API Routes (Amplify SSR)  |
|  (Passenger/Ops)   |                 |  GET  /api/health, GET/POST /trips |
+--------------------+                 |  POST /simulate /poll /reanchor    |
+--------------------+   Signed JSON   |  POST /webhook /ingest/webhook     |
|  Generic Webhook   | --------------> +-----------------+------------------+
|  (HMAC-SHA256)     |   (Fail-closed)                   |
+--------------------+                                   v
+--------------------+     5m Cron     +-----------------+------------------+     Publish     +-------------------+
|  Amazon            | --------------> |  AWS Lambda                        | --------------> |  Amazon SNS       |
|  EventBridge       |  (rate: 5 min)  |  risk-evaluator (EMF staleness)    | (10/hr Cap +    |  fogline-alerts   |
+--------------------+                 +--------+--------+------------------+  DynamoDB Lock) +-------------------+
                                                |        |
                                 Retries=2 /    |        | Read / Write
                                 onFailure SQS  v        v
+--------------------+                 +--------+--------+------------------+   3 CW Alarms   +-------------------+
|  SQS Dead-Letter   | <-------------- |  Amazon DynamoDB                   | --------------> |  SNS Ops Topic    |
|  fogline-evaluator |                 |  FoglineTrips (trips/locks/cap/cfg)|  (Stale>600s,  | fogline-ops-alerts|
|       -dlq         |                 +------------------------------------+   Errors, DLQ)  +-------------------+
+--------------------+
```

---

## Judges' Fast Verification (`$WEBHOOK_SECRET` / `$UI_ACTION_SECRET`)

```bash
BASE="https://main.dy3m6l0h1cobn.amplifyapp.com"

# 1. Public read-only endpoints (returns mode, region, anchored clock, trips, sanitized alertLog)
curl -s "$BASE/api/health"
curl -s "$BASE/api/trips"

# 2. Mutating routes fail closed with 401 when unsigned
curl -i -s -X POST "$BASE/api/poll"
curl -i -s -X POST "$BASE/api/simulate" -H "Content-Type: application/json" -d '{"tripId":"trip-bbs-hwh-ndls","deltaMin":45}'

# 3. Authenticated signed call (with WEBHOOK_SECRET / UI_ACTION_SECRET)
BODY='{"tripId":"trip-bbs-hwh-ndls","deltaMin":45}'
SIG=$(printf '%s' "$BODY" | openssl dgst -sha256 -hmac "$WEBHOOK_SECRET" | awk '{print $NF}')
curl -i -s -X POST "$BASE/api/simulate" \
  -H "Content-Type: application/json" \
  -H "X-Fogline-Signature: sha256=$SIG" \
  -d "$BODY"

# Signed external webhook trigger
WH_BODY='{"trainNo":"12278","stationCode":"HWH","delayMin":55,"visibilityMeters":65,"source":"NTES"}'
WH_SIG=$(printf '%s' "$WH_BODY" | openssl dgst -sha256 -hmac "$WEBHOOK_SECRET" | awk '{print $NF}')
curl -i -s -X POST "$BASE/api/webhook" \
  -H "Content-Type: application/json" \
  -H "X-Fogline-Signature: sha256=$WH_SIG" \
  -d "$WH_BODY"
```
Run the automated read-only + `401` audit script: `bash scripts/verify-live.sh "$BASE"`.

---

## Security Boundary & Abuse Friction
- **True Authentication Boundary:** External ingestion (`POST /api/webhook`, `/api/ingest/webhook`) and external API mutations strictly enforce `X-Fogline-Signature` HMAC-SHA256 verification (`crypto.timingSafeEqual`) against `WEBHOOK_SECRET` and fail closed with `401 Unauthorized`.
- **UI Abuse Friction (Not Authentication):** Interactive dashboard triggers attach a rotating 30-minute SSR-minted `X-Fogline-Ui-Token` (`UI_ACTION_SECRET`) paired with an `8 req/min` rate limit (`429` + `Retry-After` + `resetAt`). Because a scraper can fetch fresh tokens on page loads across edge buckets, this is documented as **abuse friction, not authentication**.
- **Cost & Inbox Safeguard:** Real alert protection comes from the **global durable DynamoDB 10/hour SNS publish cap** (`sns-cap#YYYY-MM-DDTHH`) plus per-trip, **per-journey-cycle** conditional `PutCommand` dedupe locks (`dedupe#<tripId>#<IST-date>#bucket-<n>`). Re-anchoring (`POST /api/reanchor`) cannot publish to SNS, never erases `sentAlerts` / `alertLog` / `alertCount`, and only clears cooldown state when entering a new daily cycle.

---

## Scope & Limitations
- **Separate-Ticket Focus:** Built specifically for broken-journey passengers holding independent Leg 1 and Leg 2 tickets (missed transfers put the second ticket at risk—rebooking or cancellation follows IRCTC rules).
- **Approximate Timetables & Scenario Clocks:** All 16 seeded and fallback train timings carry `timetableBasis: "approximate"` and are documented in [docs/TIMETABLES.md](./docs/TIMETABLES.md). Seeded delays and `BBS` / `LKO` replay windows are fixed-cycle scenarios anchored server-side (`Scenario fog event at HH:MM IST`), kept visually distinct from `Live now` Open-Meteo weather. Winter fog regularly reschedules or cancels trains; always verify live timings on NTES or the IRCTC app.
- **Clock Lifecycle & Per-Cycle Dedupe:** Alert dedupe locks and keys are scoped per daily journey cycle (`YYYY-MM-DD` IST departure date), so rolling into Cycle N+1 clears cooldown cleanly without ever deleting `sentAlerts`, `alertLog`, or `alertCount` (same-cycle re-anchors also keep cooldown and alert history intact). Once Leg 1 arrives at the junction (`Leg 1 arrived; connection window closed`), Fogline stops firing repeat connection alerts; while active (`Leg 1 en route`), projected arrival times stay synchronized across the UI, API, `.ics` export, and SNS email body.
- **No Public NTES API:** Indian Railways NTES does not expose a public live API; external delay ingestion is modeled as a signed generic webhook (`POST /api/webhook`).
- **Heuristic Model, Not ML:** Fog risk scoring and `+30m / +60m / +90m` projections use explicit deterministic heuristics; corridor multipliers (`MB 1.30x`, `CNB 1.25x`, `HWH 1.12x`) are assumptions to be calibrated against historical delay data.
- **Test Hook Safety:** The DLQ test trigger (`forceDlqTest`) is gated solely on `ENABLE_DLQ_TEST=true`, which is unset by default and absent from `amplify/backend.ts` and `amplify.yml`.
- **Weather Attribution:** Junction visibility and humidity come from [Open-Meteo.com](https://open-meteo.com/) under CC BY 4.0 (non-commercial hackathon use; production requires a commercial plan or IMD/METAR feed).
- **Region Trade-Off:** The hackathon sandbox runs in `ap-southeast-2` (Sydney) where the Amplify Gen 2 stack was provisioned; production deployment targets `ap-south-1` (Mumbai) for Indian data residency and lower regional latency, using Email / Push / WhatsApp where commercial Indian SMS requires TRAI DLT registration.

---

## Tests & Documentation Links
- **Unit & Route Tests (`npm test`):** **53 / 53 passing** across 12 Vitest suites (`risk-engine` 11, `store-durability` 8, `webhook-auth` 5, `fog-forecast` 5, `dedupe-lock` 5, `fog-weather` 4, `auth-routes` 4, `dlq-test-hook` 4, `pnr-parser` 2, `ics-export` 2, `staleness-metric` 2, `trip-view-model` 1).
- **Detailed Docs:**
  - [Timetables & Verification Sources](./docs/TIMETABLES.md)
  - [Architecture, Scoring Formulas & Cost Math](./docs/ARCHITECTURE-AND-COSTS.md)
  - [Live Deployment Verification (`scripts/verify-live.sh`)](./docs/VERIFY.md)
  - [Alarm & DLQ Owner Proof Runbook](./docs/PROVE-ALARMS.md)
  - [Hackathon Demo Script (<3 min)](./docs/DEMO-SCRIPT.md)
  - [Hackathon & Builder Center Submission Draft](./docs/SUBMISSION.md)
