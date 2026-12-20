# FOGLINE — Event-Driven Winter Fog Connection Risk Engine

**Fogline** monitors two-leg separate-ticket railway journeys on AWS (`Amplify`, `EventBridge`, `Lambda`, `DynamoDB`, `SNS`, `SQS`, `CloudWatch`), computing deterministic transfer margins before the junction, surfacing the earliest viable recovery train, and enforcing per-cycle DynamoDB dedupe locks plus a global hourly SNS publish cap.

- **Demo Video (<3 min):** `TODO: [ADD_YOUTUBE_URL_AFTER_RECORDING]`
- **Live App (AWS Amplify):** https://main.dy3m6l0h1cobn.amplifyapp.com
- **Who is this for:** Passengers traveling on **separate tickets (broken journeys)** where Leg 1 ends at a fog-prone junction and Leg 2 is booked independently—so a missed transfer leaves the onward ticket at risk unless you rebook or cancel under IRCTC rules.

---

## Judge Path in 90 Seconds

1. **Step through the deterministic math with zero limits or SNS noise:** Open [/judge](https://main.dy3m6l0h1cobn.amplifyapp.com/judge) (`REPLAY: no alerts are sent from this page`) and click `+15m` then `+45m` on `BBS → HWH → NDLS` to watch `SAFE -> WATCH -> MISS_LIKELY`, fallback train `12273`, and the latest logged SNS alert.
2. **Inspect the live dashboard & execution trace:** Open [the main dashboard](https://main.dy3m6l0h1cobn.amplifyapp.com) to inspect `Live now · Open-Meteo` visibility, fixed-cycle anchored scenario timings, `+30m / +60m / +90m` heuristic delay projections, and the AWS `Execution Trace` (`Event ID`, `DynamoDB`, `Lambda`, conditional lock status, and `SNS MessageId`).
3. **Verify the architecture & safety evidence:** Open [/evidence](https://main.dy3m6l0h1cobn.amplifyapp.com/evidence) for the sanitized AWS diagram, Well-Architected mapping, single-source CloudWatch alarm thresholds, and Vitest test coverage (`59 / 59` across `14` suites), or run `bash scripts/verify-live.sh "https://main.dy3m6l0h1cobn.amplifyapp.com"`.

---

## What Is Real vs. Simulated

| Layer / Signal | Status | Notes |
| :--- | :--- | :--- |
| **Junction weather visibility & humidity (`MB`, `CNB`, `HWH`)** | **Real (Live now)** | Keyless Open-Meteo API (`5m` cache, `3s` timeout fallback showing `"Live weather unavailable"` on error; CC BY 4.0). |
| **AWS Amplify SSR, DynamoDB (`FoglineTrips`), Lambda (`risk-evaluator`)** | **Real (AWS LIVE)** | Persisted trip state, server-side scenario anchor, conditional cycle locks, and DynamoDB-backed rate/publish caps in `ap-southeast-2`. |
| **EventBridge `5m` cron (`fogline-5min-fog-poll`) & CloudWatch Alarms** | **Real (AWS Infrastructure)** | Scheduled 5-minute Lambda execution emitting EMF `MaxTripStalenessSeconds`, SQS DLQ (`fogline-evaluator-dlq`), and isolated `fogline-ops-alerts` topic. |
| **Amazon SNS email delivery (`fogline-alerts`)** | **Real (AWS SNS)** | Live `PublishCommand` email dispatch returning `snsMessageId`, guarded by per-cycle conditional locks and a `10/hr` global cap. |
| **Train delays, timetable clock times, & escalation model** | **Simulated / Approximate** | Replayable winter fog delays (NTES has no public API; modeled via signed webhook `POST /api/webhook`), deterministic heuristic escalation, and `approximate` timetables (`docs/TIMETABLES.md`). |

---

## Architecture

![Fogline AWS Event-Driven Architecture](./docs/images/architecture.svg)

---

## Why This Is Different From a Plain Delay Alert

- **Predicts connection risk before the junction:** Evaluates `effectiveBufferMin = (leg2ScheduledDep - (leg1ScheduledArr + delayMin)) - stationTransferMin` and `netMarginMin = effectiveBufferMin - personalBufferMin` (`SAFE >= 20`, `WATCH 0..19`, `MISS_LIKELY < 0`) so passengers act before landing late.
- **Selects the earliest viable fallback:** Recommends the first Leg 2 candidate departing at least `stationTransferMin + 15m` after projected arrival, reporting `connectionMarginMin` with personal buffer already subtracted.
- **Per-journey-cycle dedupe:** Dedupe keys and DynamoDB `PutCommand` lock IDs include the IST departure date (`YYYY-MM-DD`), suppressing repeat polls within one cycle while cleanly resetting cooldowns on Cycle `N+1` without losing history.
- **Durable alert history:** `sentAlerts` receipts and `alertCount` live on the DynamoDB item independently of the 12-entry `auditTrail` cap so `13+` EventBridge polls never evict `snsMessageId`.
- **DLQ and staleness alarms:** Failed EventBridge/async Lambda runs route to `fogline-evaluator-dlq`; missing/stale evaluations (`> 600s`, `BREACHING`), Lambda `Errors`, and DLQ depth alert `fogline-ops-alerts` separately from passengers.
- **Fail-closed signed webhooks & documented abuse friction:** `POST /api/webhook` and `/api/ingest/webhook` enforce `HMAC-SHA256` signatures (`401` if missing or unconfigured); UI action routes enforce rotating tokens + `8/min` limits (documented as abuse friction, not authentication) alongside the durable `10/hr` SNS publish cap.
- **Honest labeling & localized previews:** Every card explicitly separates `Live now` weather from `Scenario fog event at HH:MM IST (not now)` and labels timetables `approximate`. Localized alert previews (`English`, `हिन्दी`, `ଓଡ଼ିଆ`), `.ics` export, and WhatsApp share links help passengers act immediately.

---

## Scope & Limitations

- **Approximate timetables:** All 16 seeded and fallback train timings carry `timetableBasis: "approximate"` (see [docs/TIMETABLES.md](./docs/TIMETABLES.md)). Winter fog regularly reschedules or cancels trains; confirm live running status on NTES or the IRCTC app.
- **No public NTES railway feed:** Indian Railways NTES does not expose a public live API; external delay ingestion is modeled as a signed generic webhook (`POST /api/webhook`, `20/min` limit) and booking-text parser (`POST /api/trips/parse-pnr`).
- **Deterministic heuristic model, not ML:** Risk scoring and `+30m / +60m / +90m` delay projections use deterministic heuristics (`MB 1.30x`, `CNB 1.25x`, `HWH 1.12x` assumed constants awaiting historical delay calibration).
- **Test hook safety:** `forceDlqTest` is gated on `ENABLE_DLQ_TEST=true`, which stays unset in production and absent from `amplify/backend.ts` and `amplify.yml`.
- **Weather attribution:** Junction visibility and humidity come from [Open-Meteo.com](https://open-meteo.com/) under CC BY 4.0 (non-commercial hackathon use; production requires a commercial plan or IMD/METAR feed).
- **Region & notification trade-off:** The hackathon sandbox runs in `ap-southeast-2` (Sydney) where the Amplify Gen 2 stack was provisioned; production deployment targets `ap-south-1` (Mumbai) for Indian data residency and lower regional latency, using Email / Push / WhatsApp where commercial Indian SMS requires TRAI DLT registration.

---

## Detailed Documentation

- [Read-Only Judge Replay](/judge) & [Sanitized Evidence Pack](/evidence)
- [Timetables & Sources](./docs/TIMETABLES.md)
- [Architecture, Scoring Formulas & Cost Math](./docs/ARCHITECTURE-AND-COSTS.md)
- [Live Verification Script & Guide](./docs/VERIFY.md) (`bash scripts/verify-live.sh "https://main.dy3m6l0h1cobn.amplifyapp.com"`)
- [Alarm & DLQ Owner Proof Runbook](./docs/PROVE-ALARMS.md)
- [Hackathon Submission Pack](./docs/SUBMISSION.md)
- [Demo Script (< 3 min)](./docs/DEMO-SCRIPT.md)
- [Unit & Route Tests (`npm test`)](./src/lib/evidence-tests.json) — **59 / 59 passing** across 14 Vitest suites
