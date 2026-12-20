# Fogline Demo Script v2 (`2:30` Full Walkthrough + `30s` Teaser Cut)

## Pre-Recording Checklist
1. Open `https://main.dy3m6l0h1cobn.amplifyapp.com` and verify `BBS → HWH → NDLS` starts at **Reset** (`SAFE`, `+5m` baseline, `+25m` net margin).
2. Confirm the **10/hour SNS publish cap** has headroom (`alertCount` resets safely; run at most **one dry run** beforehand so inbox & cap stay clean).
3. Record strictly in order: **reset → trigger → inbox → re-trigger for `DEDUPLICATED`**. Do **not** click `Re-anchor` mid-take (so timetable clocks stay identical between card and email).
4. Have Gmail open in a second tab with **any ops/personal email address cropped or blurred**, plus your terminal ready for `scripts/verify-live.sh`. Never show `WEBHOOK_SECRET`, `UI_ACTION_SECRET`, or AWS account IDs.

---

## Timed `2:30` Script

### `0:00 – 0:20` · Problem & Separate-Ticket Hook (`20s`)
- **Visual:** Full view of `https://main.dy3m6l0h1cobn.amplifyapp.com`.
- **Caption:** `Broken journeys on separate tickets have zero delay protection.`
- **Voiceover:**  
  "Every winter, fog across North and East India silently delays long-distance trains by hours. Passengers traveling on separate tickets—where Leg 1 ends at a junction and Leg 2 is a separate booking—often realize too late that their connection collapsed. **Fogline** computes transfer risk early on AWS and recommends the earliest viable recovery train."

### `0:20 – 0:45` · Read-Only Judge Replay & Live vs. Scenario Clarity (`25s`)
- **Visual:** Open `/judge` (`REPLAY: no alerts are sent from this page`) → point to `Live now` Open-Meteo badge vs. `Scenario fog event placed on the timetable` badge → click `+15m` then `+45m` cleanly.
- **Caption:** `Live weather · Simulated timetable (approximate)`
- **Spoken sentence (exact):**  
  **"Weather is live; the fog event is a replayed scenario placed on the timetable."**  
  "Here on our read-only `/judge` replay, clicking `+15m` flips `BBS → HWH → NDLS` from `SAFE` to `WATCH` (`+10m` margin), and `+45m` pushes it into `MISS_LIKELY`, surfacing fallback train `12273` with zero rate-limit or SNS noise."

### `0:45 – 1:15` · Live AWS Pipeline Trigger (`+15m` → `+45m`) (`30s`)
- **Visual:** Switch to the live dashboard `/` (`AWS Ops` view) → on `BBS → HWH → NDLS`:
  1. Click **`+15m`** → visibly show **`SAFE` → `WATCH`** (`+10m` margin).
  2. Click **`+45m`** → visibly show **`WATCH` → `MISS_LIKELY`**, fallback **`12273`** (`+20m` net margin), **`Add to Calendar (.ics)`**, and the **Execution Trace** strip (`Event ID`, `DynamoDB FoglineTrips`, `Lambda`, `SENT · conditional write acquired`, and **`snsMessageId`**).
- **Caption:** `Live AWS Lambda -> DynamoDB -> Amazon SNS (ap-southeast-2)`
- **Voiceover:**  
  "On the live console, `+15m` moves Bhubaneswar–Howrah–Delhi into `WATCH`, and `+45m` fires the real pipeline: Amplify SSR invokes `risk-evaluator` Lambda, persists state in DynamoDB, recommends `12273`, and logs the live `snsMessageId` right here in Execution Trace."

### `1:15 – 1:35` · Matching Real Gmail SNS Alert (`20s`)
- **Visual:** Switch to Gmail tab (recipient/ops address cropped) showing **`[FOGLINE ALERT] BBS → HWH → NDLS`**, highlighting matching **subject line and exact IST projected arrival & fallback departure times** (cross-checked against the dashboard; `snsMessageId` stayed on the Execution Trace).
- **Caption:** `Real Amazon SNS delivery matching dashboard IST clocks`
- **Voiceover:**  
  "Switching to Gmail, here is the live Amazon SNS email—matching the dashboard subject line, separate-booking warning, and exact IST projected arrival and fallback departure times."

### `1:35 – 1:55` · Deduplication (`DEDUPLICATED`) & Evidence Page (`20s`)
- **Visual:** Back on dashboard, click **`+15m`** (or **`Sync`**) on `BBS → HWH → NDLS` → point to **`DEDUPLICATED`** (`0` duplicate emails sent), then open `/evidence` showing the architecture SVG, Well-Architected table, CloudWatch alarm thresholds, and `59/59` test summary.
- **Caption:** `Per-cycle DynamoDB lock + 10/hr cap prevents spam`
- **Voiceover:**  
  "Re-triggering in the same daily journey cycle is atomically suppressed by DynamoDB conditional locks (`DEDUPLICATED`) plus a global 10-per-hour SNS cap. And `/evidence` collects our architecture diagram, Well-Architected mapping, CloudWatch DLQ/staleness alarms, and `59` automated tests."

### `1:55 – 2:15` · Live Read-Only Security & Parity Script (`20s`)
- **Visual:** Terminal running (no secrets or `curl` tokens on screen):
  ```bash
  bash scripts/verify-live.sh "https://main.dy3m6l0h1cobn.amplifyapp.com"
  ```
- **Caption:** `All unsigned mutations fail closed (401) · Zero leaked secrets`
- **Voiceover:**  
  "Running `scripts/verify-live.sh` proves without any secrets that all unsigned mutating routes fail closed with HTTP `401`, `alertCount` matches `alertLog` parity, every corridor evaluated under 10 minutes, and zero ARNs, account IDs, or emails leak."

### `2:15 – 2:30` · Honest Limitations & Reset Close (`15s`)
- **Visual:** Click **`Reset`** on `BBS → HWH → NDLS` so all three corridors return to clean baseline.
- **Caption:** `No public NTES feed · Deterministic heuristic · Mumbai ap-south-1 planned`
- **Voiceover:**  
  "To stay transparent on scope: weather is live, the fog event is a replayed scenario placed on an approximate timetable because NTES has no public API, scoring uses deterministic heuristics rather than ML, and Mumbai `ap-south-1` with TRAI DLT SMS is next. Thank you."

---

## `30s` Teaser Cut (For Social / Short Pitch)
- **`0:00 – 0:08`:** *"Fog delays break separate-ticket Indian rail transfers. **Fogline** tracks margins before the junction on AWS."* (Visual: Dashboard 3 corridors)
- **`0:08 – 0:18`:** *"Click `+15m` then `+45m`: `SAFE` becomes `WATCH`, then `MISS_LIKELY`, surfacing fallback `12273` and dispatching a real Amazon SNS alert."* (Visual: `+15m -> +45m` + Indigo Recovery + `snsMessageId`)
- **`0:18 – 0:25`:** *"Weather is live via Open-Meteo; scenarios replay cleanly with per-cycle DynamoDB dedupe locks and a 10/hr cap."* (Visual: Gmail alert + `DEDUPLICATED` trace)
- **`0:25 – 0:30`:** *"Explore `/judge` and `/evidence` live on AWS Amplify."* (Visual: `/evidence` architecture SVG)
