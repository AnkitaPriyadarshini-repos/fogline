# Fogline Live Deployment Verification (`scripts/verify-live.sh`)

Run this read-only audit script against the deployed Amplify app using **only `curl` and `python3`** (works on Linux, macOS, Git Bash, and AWS CloudShell):

```bash
bash scripts/verify-live.sh https://main.dy3m6l0h1cobn.amplifyapp.com
```

Run `bash scripts/verify-live.sh --help` for usage and exit codes. Zero secrets or AWS credentials are needed or printed.

---

## What Each Check Proves

| Check | What It Verifies | What a `PASS` Means |
| :--- | :--- | :--- |
| **`GET /api/health` & `/api/trips`** | HTTP 200 reachability within `curl` timeouts (`--connect-timeout 10 --max-time 20`) | SSR runtime and public read APIs respond reliably without timing out. |
| **Unsigned `POST` 401 checks** | `/api/poll`, `/api/simulate`, `/api/reanchor`, `/api/webhook` without signatures or UI tokens | All mutating endpoints fail closed (`401 Unauthorized`). |
| **Forbidden mock markers** | Scans `/api/trips` for `DEMO_SEED`, `SIMULATION`, and `seed-baseline` | Production live response is free of mock/fallback fixture markers (`0` matches). |
| **Public leak checks** | Scans `/api/health` and `/api/trips` for `arn:aws:`, 12-digit IDs, email addresses, and `"diagnostics"` | Public APIs strip AWS account identifiers, ARNs, internal diagnostics, and recipient emails. |
| **`scenarioAnchoredAt` check** | Verifies non-empty valid ISO-8601 `scenarioAnchoredAt` | Fixed-cycle timetable anchor is persisted and returned cleanly. |
| **`lastEvaluatedAt` freshness** | Computes `now - lastEvaluatedAt` per trip and fails if missing or `> 10` minutes | Background EventBridge evaluator cron (`rate(5 minutes)`) is actively updating every corridor. |
| **`alertCount === alertLog` parity** | Verifies each trip's `alertCount` equals its entries in `alertLog`, and total `alertCount === len(alertLog)` | Stored durable alerts, cycle rollovers, and audit-trail eviction cannot drift out of sync. |
| **`timetableBasis` check** | Confirms every trip carries explicit `timetableBasis` metadata (`approximate`) | Consumers and UI always receive honest timetable sourcing metadata. |

## Interpreting Overall Output

- **`PASS: All live read-only security, freshness, parity, and leak checks succeeded.` (exit `0`)**: Every check above passed on the target deployment.
- **Any `FAIL:` line (exit `1`)**: At least one invariant failed (for example, EventBridge polling stalled `> 10m`, missing auth gate, mock marker regression, or broken parity). Inspect the failing `FAIL:` line and check Amplify env vars or CloudWatch alarms before demoing.
