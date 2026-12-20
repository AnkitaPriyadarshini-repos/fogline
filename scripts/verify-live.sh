#!/usr/bin/env bash
set -euo pipefail

DEFAULT_BASE="https://main.dy3m6l0h1cobn.amplifyapp.com"

usage() {
  cat <<'EOF'
Usage: bash scripts/verify-live.sh [BASE_URL]

Read-only security, freshness, parity, and leak audit against a deployed Fogline instance.
Requires only `curl` and `python3`. Never requires or prints secrets, ARNs, account IDs, or emails.

Arguments:
  BASE_URL    Optional deployed base URL (defaults to $BASE or the Amplify live URL)

Options:
  -h, --help  Show this help message and exit

Exit codes:
  0  All PASS checks succeeded
  1  Dependency missing, network error, or one or more FAIL checks triggered
EOF
}

case "${1:-}" in
  -h|--help)
    usage
    exit 0
    ;;
esac

for dep in curl python3; do
  if ! command -v "$dep" >/dev/null 2>&1; then
    echo "FAIL: Missing required dependency: $dep"
    exit 1
  fi
done

BASE="${1:-${BASE:-$DEFAULT_BASE}}"
BASE="${BASE%/}"

CURL_TIMEOUT_ARGS=(--connect-timeout 10 --max-time 20)

echo "=== Fogline Live Read-Only & Security Audit ($BASE) ==="

HEALTH_JSON=""
TRIPS_RAW=""
if ! HEALTH_JSON=$(curl -fsS "${CURL_TIMEOUT_ARGS[@]}" "$BASE/api/health"); then
  echo "FAIL: GET /api/health did not return HTTP 200 within timeout"
  exit 1
fi
if ! TRIPS_RAW=$(curl -fsS "${CURL_TIMEOUT_ARGS[@]}" "$BASE/api/trips"); then
  echo "FAIL: GET /api/trips did not return HTTP 200 within timeout"
  exit 1
fi

POLL_STATUS=$(curl -s "${CURL_TIMEOUT_ARGS[@]}" -o /dev/null -w "%{http_code}" -X POST "$BASE/api/poll" -d '{}')
SIM_STATUS=$(curl -s "${CURL_TIMEOUT_ARGS[@]}" -o /dev/null -w "%{http_code}" -X POST "$BASE/api/simulate" -H "Content-Type: application/json" -d '{"tripId":"trip-bbs-hwh-ndls","deltaMin":45}')
REANCHOR_STATUS=$(curl -s "${CURL_TIMEOUT_ARGS[@]}" -o /dev/null -w "%{http_code}" -X POST "$BASE/api/reanchor" -d '{}')
WH_STATUS=$(curl -s "${CURL_TIMEOUT_ARGS[@]}" -o /dev/null -w "%{http_code}" -X POST "$BASE/api/webhook" -H "Content-Type: application/json" -d '{"trainNo":"12278","stationCode":"HWH","delayMin":55}')

AUTH_FAIL=0
for pair in \
  "POST_/api/poll:$POLL_STATUS" \
  "POST_/api/simulate:$SIM_STATUS" \
  "POST_/api/reanchor:$REANCHOR_STATUS" \
  "POST_/api/webhook:$WH_STATUS"; do
  name="${pair%%:*}"
  code="${pair##*:}"
  if [ "$code" = "401" ]; then
    echo "PASS: Unsigned $name -> HTTP $code"
  else
    echo "FAIL: Unsigned $name -> HTTP $code (expected 401)"
    AUTH_FAIL=1
  fi
done

PY_SCRIPT=$(cat <<'PY'
import json
import re
import sys
from datetime import datetime, timezone

lines = sys.stdin.read().splitlines()
if len(lines) < 2:
    print("FAIL: Missing /api/health or /api/trips payload")
    sys.exit(1)

health_raw = lines[0]
trips_raw = lines[1]
combined_raw = health_raw + "\n" + trips_raw

failed = False

bad_matches = re.findall(r"(?:DEMO_SEED|SIMULATION|seed-baseline)", trips_raw, flags=re.IGNORECASE)
if len(bad_matches) == 0:
    print("PASS: Forbidden mock markers count = 0")
else:
    print(f"FAIL: Forbidden mock markers count = {len(bad_matches)} (expected 0)")
    failed = True

has_arn = bool(re.search(r"arn:aws:", combined_raw))
has_acct = bool(re.search(r"(?:^|[^0-9])[0-9]{12}(?:[^0-9]|$)", combined_raw))
has_email = bool(re.search(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}", combined_raw))
has_diag = '"diagnostics"' in combined_raw
if not any([has_arn, has_acct, has_email, has_diag]):
    print("PASS: Public payload leak checks clean (hasArn=false hasAccountId=false hasEmail=false hasDiagnostics=false)")
else:
    print(f"FAIL: Public payload leak detected (hasArn={has_arn} hasAccountId={has_acct} hasEmail={has_email} hasDiagnostics={has_diag})")
    failed = True

health = json.loads(health_raw)
data = json.loads(trips_raw)
trips = data.get("trips", [])
alert_log = data.get("alertLog", [])

print(f"INFO: Health status={health.get('status')} mode={health.get('mode')} region={health.get('region')}")
print(f"INFO: Snapshot mode={data.get('mode')} region={data.get('region')} lastPolledAt={data.get('lastPolledAt')}")

anchor_raw = data.get("scenarioAnchoredAt")
anchor_ok = False
if isinstance(anchor_raw, str) and anchor_raw.strip():
    try:
        datetime.fromisoformat(anchor_raw.replace("Z", "+00:00"))
        anchor_ok = True
    except ValueError:
        anchor_ok = False

if anchor_ok:
    print(f"PASS: scenarioAnchoredAt present ({anchor_raw})")
else:
    print("FAIL: scenarioAnchoredAt missing or invalid ISO-8601 timestamp")
    failed = True

if not trips:
    print("FAIL: /api/trips returned zero trips")
    sys.exit(1)

now = datetime.now(timezone.utc)
parity_ok = True
stale_flagged = False
basis_ok = True
total_alert_count = 0

for t in trips:
    tid = t.get("id")
    ac = int(t.get("alertCount", 0))
    total_alert_count += ac
    log_matches = sum(1 for a in alert_log if a.get("tripId") == tid)
    if ac != log_matches:
        parity_ok = False

    basis = t.get("timetableBasis")
    if not basis:
        basis_ok = False

    eval_ts = t.get("lastEvaluatedAt")
    age_label = "missing"
    is_stale = True
    if isinstance(eval_ts, str) and eval_ts.strip():
        try:
            dt = datetime.fromisoformat(eval_ts.replace("Z", "+00:00"))
            age_min = (now - dt).total_seconds() / 60.0
            is_stale = age_min > 10.0
            age_label = f"{age_min:.1f}m"
        except ValueError:
            age_label = "invalid"
            is_stale = True

    if is_stale:
        stale_flagged = True

    row_status = "FAIL" if (is_stale or not basis or ac != log_matches) else "PASS"
    print(
        f"{row_status}: trip={tid} status={t.get('evaluation', {}).get('status')} "
        f"alertCount={ac} alertLogEntries={log_matches} "
        f"lastEvaluatedAge={age_label} timetableBasis={basis}"
    )

if len(alert_log) != total_alert_count:
    parity_ok = False

if parity_ok:
    print(f"PASS: Per-trip and total alertCount === alertLog parity holds ({total_alert_count} total)")
else:
    print(f"FAIL: alertCount ({total_alert_count}) != alertLog length ({len(alert_log)}) or per-trip mismatch")
    failed = True

if basis_ok:
    print("PASS: Every trip includes timetableBasis metadata")
else:
    print("FAIL: One or more trips missing timetableBasis metadata")
    failed = True

if not stale_flagged:
    print("PASS: Every trip lastEvaluatedAt is fresher than 10 minutes")
else:
    print("FAIL: One or more trips missing lastEvaluatedAt or stale (> 10 minutes)")
    failed = True

if failed:
    sys.exit(1)
PY
)

PY_STATUS=0
printf '%s\n%s\n' "$HEALTH_JSON" "$TRIPS_RAW" | python3 -c "$PY_SCRIPT" || PY_STATUS=$?

if [ "$AUTH_FAIL" != "0" ] || [ "$PY_STATUS" != "0" ]; then
  echo "FAIL: Live audit failed."
  exit 1
fi

echo "PASS: All live read-only security, freshness, parity, and leak checks succeeded."
