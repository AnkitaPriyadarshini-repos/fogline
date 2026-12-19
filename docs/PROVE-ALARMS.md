# Proving Fogline CloudWatch Alarms & SQS DLQ End-to-End

> **Important:** Do **not** run these failure drills during active judging, and **confirm your email subscription** on `fogline-ops-alerts` *before* triggering either alarm (CloudWatch alarm SNS actions send nothing while a subscription is `PendingConfirmation`).

---

## 0. Prerequisite: Subscribe & Confirm Ops Email on `fogline-ops-alerts`

Both `fogline-stale-evaluations` and `fogline-evaluator-dlq-depth` route to the dedicated operational SNS topic `fogline-ops-alerts` (separate from passenger `fogline-alerts`):

```bash
OPS_ARN=$(aws sns list-topics --region ap-southeast-2 --query "Topics[?ends_with(TopicArn, ':fogline-ops-alerts')].TopicArn" --output text)
aws sns subscribe --region ap-southeast-2 --topic-arn "$OPS_ARN" --protocol email --notification-endpoint "your-email@example.com"
```

Open the confirmation email and click **Confirm subscription**, then check alarm actions point to `$OPS_ARN`:

```bash
aws cloudwatch describe-alarms --region ap-southeast-2 \
  --alarm-names fogline-evaluator-dlq-depth fogline-stale-evaluations \
  --query "MetricAlarms[].{Name:AlarmName,State:StateValue,Actions:AlarmActions}"
```

---

## 1. Proving Lambda Async Failure → `fogline-evaluator-dlq` → `fogline-evaluator-dlq-depth` Alarm

Do **not** modify `FOGLINE_TRIPS_TABLE` in the AWS Console (this creates Amplify stack drift and is overwritten on the next push), and do **not** send a synthetic SQS message directly (which only tests the alarm, not Lambda → DLQ wiring).

Instead, invoke the deployed Lambda **asynchronously** (`--invocation-type Event`) with the built-in test trigger so the handler throws genuinely:

```bash
FN_NAME=$(aws lambda list-functions --region ap-southeast-2 --query "Functions[?contains(FunctionName, 'riskevaluator')].FunctionName" --output text)

aws lambda invoke \
  --region ap-southeast-2 \
  --function-name "$FN_NAME" \
  --invocation-type Event \
  --cli-binary-format raw-in-base64-out \
  --payload '{"forceDlqTest":true,"reason":"Hackathon DLQ verification"}' \
  dlq-invoke-out.json
```

**Expected Timing & Proof Screenshots:**
1. Lambda runs `retryAttempts: 2` asynchronously (~2–4 minutes total with backoff) before forwarding the failed invocation payload via `onFailure` to `fogline-evaluator-dlq`.
2. Within ~5 minutes after the failed record lands in `fogline-evaluator-dlq`, `fogline-evaluator-dlq-depth` transitions to **`In alarm`** (`ApproximateNumberOfMessagesVisible >= 1`) and emails **`fogline-ops-alerts`**.
3. Capture screenshots of:
   - SQS `fogline-evaluator-dlq` message body showing the `forceDlqTest` failure
   - CloudWatch `fogline-evaluator-dlq-depth` in **`In alarm`** with `AlarmActions -> fogline-ops-alerts`
   - Received `fogline-ops-alerts` email
4. Cleanup: Purge `fogline-evaluator-dlq` (`aws sqs purge-queue`) so the alarm returns to **`OK`**.

---

## 2. Proving `fogline-stale-evaluations` Alarm (`treatMissingData: BREACHING`)

- What this alarm tests: **"the scheduled evaluator stopped running"** (zero Lambda `Invocations` across `3` consecutive 5-minute periods = 15 minutes).
- What it does **not** test: an application-level bug where the Lambda kept running but skipped updating a trip's `lastEvaluatedAt` timestamp. That per-corridor staleness condition is tracked independently by each trip's `lastEvaluatedAt` field (`Evaluated Xm ago` amber badge > 15m in the UI) and verified in our polling/durability suite ([store-durability.test.ts](../src/lib/__tests__/store-durability.test.ts)).

Steps to prove the evaluator-stopped alarm:
1. Disable the EventBridge rule outside judging hours:
   ```bash
   aws events disable-rule --region ap-southeast-2 --name fogline-5min-fog-poll
   ```
2. Wait **15–20 minutes** (`3 × 5m` missing invocation datapoints; `treatMissingData: BREACHING`).
3. `fogline-stale-evaluations` transitions to **`In alarm`** and notifies `fogline-ops-alerts`. Capture screenshots of the **`In alarm`** graph + received email.
4. **Immediately re-enable** the schedule before testing/demoing:
   ```bash
   aws events enable-rule --region ap-southeast-2 --name fogline-5min-fog-poll
   ```
