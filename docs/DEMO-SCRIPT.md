# Fogline Hackathon Demo Script (< 3 Minutes · Target 2:45)

> **Before Recording:** Click **Reset** on `BBS → HWH → NDLS` first so the board starts cleanly with 1 `MISS_LIKELY` (`LKO → MB → DEC`), 1 `WATCH` (`HWH → CNB → NDLS`), and 1 `SAFE` (`BBS → HWH → NDLS`). Record strictly in order: **reset → trigger → inbox → re-trigger for `DEDUPLICATED`** (never click `Re-anchor` mid-take). Have Gmail, CloudWatch alarm proof screenshots (with your ops email address cropped or blurred), and a terminal window open side-by-side. Do **not** expose `WEBHOOK_SECRET`, `UI_ACTION_SECRET`, ops emails, or AWS account IDs on screen.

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
"Notice two things right away: first, Fogline is built for passengers on **separate tickets** who lose unprotected onward bookings. Second, **weather is live; the fog event is a replayed scenario placed on the timetable**, and all timetables are clearly labeled **approximate**—advising passengers to confirm live timings on NTES or the IRCTC app."

---

## 0:45 – 1:15 · Trigger Fog Delay (`SAFE` → `WATCH` → `MISS_LIKELY`) & Recovery Train (30s)
**UI Clicks:**
- Switch toggle to **`AWS Ops`** (briefly inspect formula/volatility if helpful).
- On **`BBS → HWH → NDLS`** (starts at `SAFE`, `+5m` baseline, `+25m` net margin):
  1. Click **`+15m`** once (`+20m` delay, `+10m` net margin) → show transition **`SAFE` → `WATCH`**.
  2. Click **`+45m`** once (`+65m` delay, `-35m` net margin) → show transition **`WATCH` → `MISS_LIKELY`**.
- Point to:
  1. Indigo **Recovery Option Active** panel surfacing **`12273`** (`+20m` net margin), **`Add to Calendar (.ics)`**, and **`Share on WhatsApp`**
  2. **Execution Trace** strip showing `Event ID`, `DynamoDB FoglineTrips` write timestamp, `Lambda` duration (ms), conditional lock (`SENT · conditional write acquired`), and real **`snsMessageId`**.

**Voiceover:**  
"When we add a `+15m` fog delay on `BBS → HWH → NDLS`, it shifts cleanly from `SAFE` to `WATCH`. Adding `+45m` pushes it into `MISS_LIKELY`: Next.js SSR invokes our `risk-evaluator` Lambda, writes state to DynamoDB, surfaces fallback train `12273` subtracting both station transfer and personal buffers, and logs the real `snsMessageId` right here in the Execution Trace."

---

## 1:15 – 1:35 · Real SNS Alert Email & Matching Clock Times (20s)
**Visual:** Switch briefly to your **Gmail inbox** (keeping any recipient/ops email address cropped or blurred if visible) displaying the newly received **`[FOGLINE ALERT] BBS → HWH → NDLS`** email, matching the dashboard by **subject line and exact IST projected arrival & fallback departure times** (note: `snsMessageId` is verified on the dashboard Execution Trace / Alert Drawer).  
**Voiceover:**  
"And here in Gmail is the matching `[FOGLINE ALERT] BBS → HWH → NDLS` email delivered by Amazon SNS `fogline-alerts`—explicitly noting the separate booking, advising to check IRCTC rules, and matching the exact IST projected arrival and fallback train departure times on the dashboard."

---

## 1:35 – 1:55 · Deduplication (`DEDUPLICATED`) & Live AWS Architecture Modal (20s)
**UI Clicks:**
- Re-trigger **`+15m`** (or click **`Sync`**) on `BBS → HWH → NDLS` → point out `Execution Trace` showing **`DEDUPLICATED`** (`0` duplicate emails sent, since worsening `< 30m` stays locked in the same daily cycle).
- Click **`Architecture`** in the top bar.

**Voiceover:**  
"Re-triggering or re-polling in the same journey cycle does not spam the passenger's inbox—DynamoDB conditional locking suppresses duplicates (`DEDUPLICATED`). And in the Architecture view, EventBridge polls `risk-evaluator` Lambda every 5 minutes, backed by `FoglineTrips`, our 10/hour SNS cap, an SQS Dead-Letter Queue (`fogline-evaluator-dlq`), and a separate `fogline-ops-alerts` topic."

---

## 1:55 – 2:15 · Live Read-Only & Fail-Closed Auth Script (20s)
**Terminal Command:** Run (never paste `curl` commands containing secrets on screen):
```bash
bash scripts/verify-live.sh "https://main.dy3m6l0h1cobn.amplifyapp.com"
```
**Voiceover:**  
"Our read-only live audit script confirms without any secrets that all unsigned `POST` calls to `/api/poll`, `/api/simulate`, `/api/reanchor`, and `/api/webhook` fail closed with HTTP `401`, every trip's `alertCount` matches `alertLog`, `lastEvaluatedAt` stays fresh under 10 minutes, and `GET /api/trips` leaks zero ARNs, account IDs, or email addresses—all green `PASS:` checks backed by `53/53` Vitest unit checks."

---

## 2:15 – 2:30 · Alarm & DLQ Proof Screenshots (15s)
**Visual:** Show CloudWatch **`In alarm`** screenshots (`fogline-evaluator-dlq-depth` after async `forceDlqTest`, and `fogline-stale-evaluations` `> 600s` `BREACHING`) + `fogline-ops-alerts` email notification (**keep the ops email address cropped or blurred**).  
**Voiceover:**  
"Operational health stays isolated on `fogline-ops-alerts`—here are our `fogline-evaluator-dlq-depth` and `fogline-stale-evaluations` alarms firing into our ops alert inbox during verification drills."

---

## 2:30 – 2:50 · Honest Limitations & Close (20s)
**UI Clicks:** Click **`Reset`** on `BBS → HWH → NDLS` so the board finishes clean.  
**Voiceover:**  
"To be honest about limitations: Indian Railways NTES has no public live API, so delay ingestion uses a signed generic webhook and simulated scenario timelines; risk scoring and projections are deterministic heuristics rather than ML; timetables are approximate; and Mumbai `ap-south-1` with TRAI DLT compliance is planned for production. Thank you—this is Fogline."
