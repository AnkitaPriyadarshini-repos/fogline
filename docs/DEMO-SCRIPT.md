# Fogline Hackathon Demo Script (< 3 Minutes · Target 2:45)

> **Before Recording:** Ensure the live board starts with 1 `MISS_LIKELY` (`LKO → MB → DEC`), 1 `WATCH` (`HWH → CNB → NDLS`), and 1 `SAFE` (`BBS → HWH → NDLS`). Have Gmail, AWS CloudWatch alarm proof screenshots, and a terminal window open side-by-side. Do **not** expose `WEBHOOK_SECRET`, `UI_ACTION_SECRET`, or account IDs on screen.

---

## 0:00 – 0:20 · Problem Statement (20s)
**Visual:** Hold on `https://main.dy3m6l0h1cobn.amplifyapp.com` showing the Midnight Rail header and 3 corridor cards.  
**Voiceover:**  
"Every December and January, dense fog across North and East India silently pushes connecting trains hours past schedule. Passengers traveling on **separate tickets**—broken journeys where Leg 1 ends at the junction and Leg 2 is booked independently—usually discover too late that their second ticket is at risk, when same-day alternatives are gone. **Fogline** is an event-driven AWS monitoring engine that tracks connection margins in real time and alerts passengers with the earliest viable recovery train."

---

## 0:20 – 0:45 · Separate-Ticket Context, Signal Legend & Approximate Timetables (25s)
**UI Clicks:**
- Point to the **`Who is this for`** separate-tickets header note and the **`Signal Legend`** (`LIVE (now)` vs `SCENARIO (placed on timetable)`).
- Point to **`Journey type: separate tickets`**, **`Timetable: approximate`** (tooltip linking to `docs/TIMETABLES.md`), **`Live now · Open-Meteo`**, and **`Scenario fog event at HH:MM IST (not now)`** on the cards.
- Pause briefly on **`HWH → CNB → NDLS`** (approximate overnight `12305` `14:05 → 04:45` connecting to morning `12033` `06:00 → 11:20`) and click **`Demo controls`** (`?` pill).

**Voiceover:**  
"Notice two things right away: first, Fogline is built for passengers on **separate tickets** who lose unprotected onward bookings. Second, we strictly separate **`Live now`** Open-Meteo junction visibility from each **`Scenario fog event at HH:MM IST (not now)`** and label all timetables **`approximate`**—advising passengers to confirm live running status on NTES or the IRCTC app."

---

## 0:45 – 1:15 · Trigger Fog Delay → `MISS_LIKELY` & Recovery Train (30s)
**UI Clicks:**
- Switch toggle to **`AWS Ops`** (briefly inspect formula/volatility if helpful).
- On **`BBS → HWH → NDLS`** (`SAFE`), click **`+45m`** once (`SIMULATE FOG DELAY`).
- Point to:
  1. Status transition (`SAFE` → `MISS_LIKELY`)
  2. Indigo **Recovery Option Active** panel surfacing **`12273`** (`+net margin`), **`Add to Calendar (.ics)`**, and **`Share on WhatsApp`**
  3. **Execution Trace** strip showing `Event ID`, `DynamoDB FoglineTrips` write timestamp, `Lambda` duration (ms), conditional lock (`SENT · conditional write acquired`), and real **`SNS MessageId`**.

**Voiceover:**  
"When we inject a `+45m` delay on `BBS → HWH → NDLS`, Next.js SSR invokes our `risk-evaluator` Lambda, writes the state to DynamoDB, and immediately recommends the earliest viable fallback train (`12273`) subtracting both station transfer and personal buffers."

---

## 1:15 – 1:35 · Real SNS Alert Email & Matching Clock Times (20s)
**Visual:** Switch briefly to your **Gmail inbox** displaying the newly received `[FOGLINE ALERT] BBS → HWH → NDLS` email (or click **`Alerts`** → localized `English / हिन्दी / ଓଡ଼ିଆ` drawer), showing the exact same projected arrival & fallback departure IST times seen on the card and `SNS MessageId`.  
**Voiceover:**  
"And here is the real email delivered by Amazon SNS `fogline-alerts`—explicitly noting the separate booking, advising to check IRCTC rules and confirm approximate times on NTES, with the exact same projected arrival, fallback train departure, and `SNS MessageId` as the dashboard."

---

## 1:35 – 1:55 · Live AWS Architecture Modal (20s)
**UI Clicks:** Click **`Architecture`** in the top bar.  
**Voiceover:**  
"Under the hood in Amplify Gen 2: EventBridge polls every 5 minutes into `risk-evaluator` Lambda, backed by DynamoDB (`FoglineTrips`) with conditional `PutCommand` dedupe locks, an hourly `10/hr` global publish cap, an SQS Dead-Letter Queue (`fogline-evaluator-dlq`), and a separate CloudWatch ops topic `fogline-ops-alerts`."

---

## 1:55 – 2:15 · Deduplication & Fail-Closed Auth Proof (20s)
**UI Click + Terminal Command:**
- Click **`Sync`** in the top bar → point out `Execution Trace` showing **`DEDUP SUPPRESSED`** (`0` duplicate emails sent).
- Run in terminal:
  ```bash
  BASE="https://main.dy3m6l0h1cobn.amplifyapp.com"
  bash scripts/verify-live.sh "$BASE"
  ```
**Voiceover:**  
"Re-polling does not spam the passenger's inbox—per-journey-cycle DynamoDB conditional locking suppresses duplicates automatically, while `Re-anchor` never erases alert history or SNS MessageIds. And as our live verification script shows (`53/53` Vitest unit checks backing it), unsigned external calls to `/api/poll`, `/api/simulate`, `/api/reanchor`, and `/api/webhook` fail closed with `401 Unauthorized`, while `GET /api/trips` leaks zero ARNs, account IDs, or email addresses."

---

## 2:15 – 2:30 · Alarm & DLQ Proof Screenshots (15s)
**Visual:** Show CloudWatch **`In alarm`** screenshots (`fogline-evaluator-dlq-depth` after async `forceDlqTest`, and `fogline-stale-evaluations` `> 600s` `BREACHING`) + `fogline-ops-alerts` email notification.  
**Voiceover:**  
"Operational health stays isolated on `fogline-ops-alerts`—here are our real `fogline-evaluator-dlq-depth` and `fogline-stale-evaluations` alarms firing into our ops inbox during verification drills."

---

## 2:30 – 2:50 · Honest Limitations & Close (20s)
**UI Clicks:** Click **`Reset`** on `BBS → HWH → NDLS` so the board finishes clean.  
**Voiceover:**  
"To be transparent on scope: Indian Railways NTES has no public API, so external delay ingestion uses a signed generic webhook, risk escalation is a deterministic heuristic rather than ML, and Mumbai `ap-south-1` with TRAI DLT compliance is planned for production. Thank you—this is Fogline."
