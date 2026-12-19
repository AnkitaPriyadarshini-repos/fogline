#!/usr/bin/env bash
set -euo pipefail

BASE="${1:-https://main.dy3m6l0h1cobn.amplifyapp.com}"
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

HAS_ARN=$(printf '%s' "$TRIPS_RAW" | grep -q "arn:aws:" && echo "true" || echo "false")
HAS_ACCT=$(printf '%s' "$TRIPS_RAW" | grep -qE "\b[0-9]{12}\b" && echo "true" || echo "false")
HAS_EMAIL=$(printf '%s' "$TRIPS_RAW" | grep -qE "[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}" && echo "true" || echo "false")
echo "Leak checks (expect all false): hasArn=$HAS_ARN hasAccountId=$HAS_ACCT hasEmail=$HAS_EMAIL"

python3 - "$HEALTH_JSON" "$TRIPS_RAW" <<'PY'
import json, sys

health = json.loads(sys.argv[1])
data = json.loads(sys.argv[2])
trips = data.get("trips", [])
alert_log = data.get("alertLog", [])

print(f"Health: status={health.get('status')} mode={health.get('mode')} region={health.get('region')}")
print(f"Trips Snapshot: mode={data.get('mode')} region={data.get('region')} scenarioAnchoredAt={data.get('scenarioAnchoredAt')} lastPolledAt={data.get('lastPolledAt')}")

parity_ok = True
for t in trips:
    tid = t.get("id")
    ac = t.get("alertCount", 0)
    log_matches = sum(1 for a in alert_log if a.get("tripId") == tid)
    if ac != log_matches:
        parity_ok = False
    print(
        f"  - {tid}: status={t.get('evaluation', {}).get('status')} "
        f"alertCount={ac} alertLogEntries={log_matches} "
        f"lastEvaluatedAt={t.get('lastEvaluatedAt')} "
        f"timetable={t.get('timetableLabel')}"
    )

print(f"alertLog total={len(alert_log)} | per-trip parityOk={parity_ok}")
PY

if [ "$POLL_STATUS" != "401" ] || [ "$SIM_STATUS" != "401" ] || [ "$REANCHOR_STATUS" != "401" ] || [ "$WH_STATUS" != "401" ]; then
  echo "ERROR: Expected 401 on all unsigned mutating endpoints"
  exit 1
fi

if [ "$BAD_COUNT" != "0" ] || [ "$HAS_ARN" = "true" ] || [ "$HAS_ACCT" = "true" ] || [ "$HAS_EMAIL" = "true" ]; then
  echo "ERROR: Public API output failed leak or forbidden-marker check"
  exit 1
fi

echo "PASS: Live audit succeeded cleanly."
