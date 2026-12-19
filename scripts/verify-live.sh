#!/usr/bin/env bash
set -euo pipefail

BASE="${1:-${BASE:-https://main.dy3m6l0h1cobn.amplifyapp.com}}"
BASE="${BASE%/}"

echo "=== Fogline Live Read-Only & 401 Security Audit ($BASE) ==="

HEALTH_JSON=$(curl -fsS "$BASE/api/health")
TRIPS_RAW=$(curl -fsS "$BASE/api/trips")

POLL_STATUS=$(curl -s -o /dev/null -w "%{http_code}" -X POST "$BASE/api/poll" -d '{}')
SIM_STATUS=$(curl -s -o /dev/null -w "%{http_code}" -X POST "$BASE/api/simulate" -H "Content-Type: application/json" -d '{"tripId":"trip-bbs-hwh-ndls","deltaMin":45}')
REANCHOR_STATUS=$(curl -s -o /dev/null -w "%{http_code}" -X POST "$BASE/api/reanchor" -d '{}')
WH_STATUS=$(curl -s -o /dev/null -w "%{http_code}" -X POST "$BASE/api/webhook" -H "Content-Type: application/json" -d '{"trainNo":"12278","stationCode":"HWH","delayMin":55}')

echo "Unsigned POST statuses (expect all 401):"
echo "  POST /api/poll     -> $POLL_STATUS"
echo "  POST /api/simulate -> $SIM_STATUS"
echo "  POST /api/reanchor -> $REANCHOR_STATUS"
echo "  POST /api/webhook  -> $WH_STATUS"

BAD_COUNT=$(printf '%s' "$TRIPS_RAW" | grep -oiE "DEMO_SEED|SIMULATION|seed-baseline" | wc -l | tr -d ' ')
echo "Forbidden mock marker count (DEMO_SEED|SIMULATION|seed-baseline, expect 0): $BAD_COUNT"

COMBINED_RAW="${HEALTH_JSON}${TRIPS_RAW}"
HAS_ARN=$(printf '%s' "$COMBINED_RAW" | grep -q "arn:aws:" && echo "true" || echo "false")
HAS_ACCT=$(printf '%s' "$COMBINED_RAW" | grep -qE "(^|[^0-9])[0-9]{12}([^0-9]|$)" && echo "true" || echo "false")
HAS_EMAIL=$(printf '%s' "$COMBINED_RAW" | grep -qE "[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}" && echo "true" || echo "false")
HAS_DIAG=$(printf '%s' "$COMBINED_RAW" | grep -q '"diagnostics"' && echo "true" || echo "false")
echo "Leak checks (expect all false): hasArn=$HAS_ARN hasAccountId=$HAS_ACCT hasEmail=$HAS_EMAIL hasDiagnostics=$HAS_DIAG"

PY_STATUS=0
python3 - "$HEALTH_JSON" "$TRIPS_RAW" <<'PY' || PY_STATUS=$?
import json, sys
from datetime import datetime, timezone

health = json.loads(sys.argv[1])
data = json.loads(sys.argv[2])
trips = data.get("trips", [])
alert_log = data.get("alertLog", [])

print(f"Health: status={health.get('status')} mode={health.get('mode')} region={health.get('region')}")
print(f"Trips Snapshot: mode={data.get('mode')} region={data.get('region')} scenarioAnchoredAt={data.get('scenarioAnchoredAt')} lastPolledAt={data.get('lastPolledAt')}")

if not trips:
    print("ERROR: Zero trips returned by /api/trips")
    sys.exit(2)

now = datetime.now(timezone.utc)
parity_ok = True
stale_flagged = False
basis_ok = True

for t in trips:
    tid = t.get("id")
    ac = t.get("alertCount", 0)
    log_matches = sum(1 for a in alert_log if a.get("tripId") == tid)
    if ac != log_matches:
        parity_ok = False

    basis = t.get("timetableBasis")
    if not basis:
        basis_ok = False

    eval_ts = t.get("lastEvaluatedAt") or t.get("updatedAt")
    age_label = "missing"
    is_stale = True
    if eval_ts:
        try:
            dt = datetime.fromisoformat(eval_ts.replace("Z", "+00:00"))
            age_min = (now - dt).total_seconds() / 60.0
            is_stale = age_min > 10.0
            age_label = f"{age_min:.1f}m"
        except ValueError:
            age_label = f"invalid({eval_ts})"
            is_stale = True

    if is_stale:
        stale_flagged = True

    flag_note = " [STALE > 10m]" if is_stale else ""
    print(
        f"  - {tid}: status={t.get('evaluation', {}).get('status')} "
        f"alertCount={ac} alertLogEntries={log_matches} "
        f"evaluatedAgeMin={age_label}{flag_note} "
        f"timetableBasis={basis} timetable={t.get('timetableLabel')}"
    )

print(f"alertLog total={len(alert_log)} | per-trip parityOk={parity_ok} | timetableBasisOk={basis_ok} | staleOver10m={stale_flagged}")

if not parity_ok or not basis_ok or stale_flagged:
    sys.exit(3)
PY

if [ "$POLL_STATUS" != "401" ] || [ "$SIM_STATUS" != "401" ] || [ "$REANCHOR_STATUS" != "401" ] || [ "$WH_STATUS" != "401" ]; then
  echo "ERROR: Expected 401 on all unsigned mutating endpoints"
  exit 1
fi

if [ "$BAD_COUNT" != "0" ] || [ "$HAS_ARN" = "true" ] || [ "$HAS_ACCT" = "true" ] || [ "$HAS_EMAIL" = "true" ] || [ "$HAS_DIAG" = "true" ]; then
  echo "ERROR: Public API output failed leak or forbidden-marker check"
  exit 1
fi

if [ "$PY_STATUS" != "0" ]; then
  echo "ERROR: Trip parity, timetableBasis, or freshness audit failed (exit $PY_STATUS)"
  exit "$PY_STATUS"
fi

echo "PASS: Live audit succeeded cleanly."
