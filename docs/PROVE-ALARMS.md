# Alarm & DLQ Proof Runbook (To Be Executed By The Owner)

> **Status:** To be executed by the owner (`NOT VERIFIED` yet; no live failure test has been executed yet).  
> **Safety Warning:** Do **not** run these failure drills while hackathon judges may be testing the live app. Confirm your ops email subscription on `fogline-ops-alerts` **first**—CloudWatch alarm SNS actions send nothing while an email subscription is `PendingConfirmation`.

---

## Infrastructure Wiring Summary (`amplify/backend.ts`)

| Resource | Purpose | Configuration |
| :--- | :--- | :--- |
| **`fogline-ops-alerts`** | Dedicated ops SNS topic (never `fogline-alerts`) | Optional `OPS_EMAIL` CDK subscription (`skipped` when unset) |
| **`fogline-stale-evaluations`** | Evaluator freshness / missing run alarm | Metric: `Fogline/Evaluator MaxTripStalenessSeconds`, threshold `> 600s`, `evaluationPeriods: 2`, `treatMissingData: BREACHING`, Alarm + OK -> `fogline-ops-alerts` |
| **`fogline-evaluator-errors`** | Lambda runtime error alarm | Metric: Lambda `Errors` (`5m` Sum), threshold `>= 1`, `evaluationPeriods: 1`, `treatMissingData: NOT_BREACHING`, Alarm + OK -> `fogline-ops-alerts` |
| **`fogline-evaluator-dlq-depth`** | Failed async invocation depth alarm | Metric: `fogline-evaluator-dlq ApproximateNumberOfMessagesVisible` (`5m` Max), threshold `>= 1`, `evaluationPeriods: 1`, Alarm + OK -> `fogline-ops-alerts` |

---

## 0. Prerequisite: Subscribe & Confirm Ops Email

Set `OPS_EMAIL` in Amplify backend build env vars (to deploy the CDK email subscription), or subscribe cleanly from the CLI without modifying Terraform/CDK drift on Lambda env vars:

```bash
OPS_TOPIC=$(aws sns list-topics --region ap-southeast-2 --query "Topics[?ends_with(TopicArn, ':fogline-ops-alerts')].TopicArn" --output text)
aws sns subscribe --region ap-southeast-2 --topic-arn "$OPS_TOPIC" --protocol email --notification-endpoint "<YOUR_OPS_EMAIL>"
```

Open the confirmation email and click **Confirm subscription**, then confirm all three alarms list `fogline-ops-alerts` in `AlarmActions` and `OKActions`:

```bash
aws cloudwatch describe-alarms --region ap-southeast-2 \
  --alarm-names fogline-stale-evaluations fogline-evaluator-errors fogline-evaluator-dlq-depth \
  --query "MetricAlarms[].{Name:AlarmName,State:StateValue,AlarmActions:AlarmActions,OKActions:OKActions}"
```

---

## 1. DLQ Proof: Async Lambda Failure → `fogline-evaluator-dlq` → Alarms Firing

- Do **not** edit `FOGLINE_TRIPS_TABLE` in the AWS Console (creates Amplify drift and breaks live trips).
- Enable the guarded test hook (`ENABLE_DLQ_TEST_HOOK=true`) in Amplify Hosting/Backend build environment variables (`amplify/backend.ts` defaults it **off** when unset), redeploy, then trigger an **asynchronous** invocation (`--invocation-type Event`) with `forceDlqTest`:

```bash
FN_NAME=$(aws lambda list-functions --region ap-southeast-2 --query "Functions[?contains(FunctionName, 'riskevaluator')].FunctionName" --output text)

aws lambda invoke \
  --region ap-southeast-2 \
  --function-name "$FN_NAME" \
  --invocation-type Event \
  --cli-binary-format raw-in-base64-out \
  --payload '{"forceDlqTest":true,"reason":"Owner DLQ proof"}' \
  dlq-invoke-out.json
```

**Expected Behavior & Timing:**
1. Lambda throws immediately (`fogline-evaluator-errors` fires within ~1–5 minutes).
2. AWS Lambda async retry policy runs **`retryAttempts: 2`** with exponential backoff (~2–4 minutes total) before forwarding the failed event via `onFailure: SqsDestination(evaluatorDlq)` into `fogline-evaluator-dlq`.
3. Within ~5 minutes after the failed message lands in SQS, `fogline-evaluator-dlq-depth` transitions to **`In alarm`** and sends an email via `fogline-ops-alerts`.
4. Capture screenshots of:
   - SQS `fogline-evaluator-dlq` visible message body
   - CloudWatch `fogline-evaluator-errors` & `fogline-evaluator-dlq-depth` in **`In alarm`**
   - Received `fogline-ops-alerts` email
5. **Cleanup:** Purge `fogline-evaluator-dlq` (`aws sqs purge-queue --region ap-southeast-2 --queue-url "<DLQ_URL>"`) and unset `ENABLE_DLQ_TEST_HOOK` so both alarms recover to **`OK`** (sending OK notifications via `OKActions`).

---

## 2. Stale Evaluation Proof (`fogline-stale-evaluations`, 600s + `BREACHING`)

- **What this drill proves:** Disabling `fogline-5min-fog-poll` proves **"the evaluator stopped"**—two consecutive 5-minute windows without a `MaxTripStalenessSeconds` datapoint trigger `treatMissingData: BREACHING`.
- **What per-trip staleness coverage does:** If an application bug caused the Lambda to keep running while skipping a trip update, `MaxTripStalenessSeconds` (`max(now - updatedAt)` across trips, unit-tested in `src/lib/__tests__/staleness-metric.test.ts`) rises past `600s` and breaches the exact same threshold (`> 600`).

Steps (outside judging hours):
1. Disable the EventBridge schedule:
   ```bash
   aws events disable-rule --region ap-southeast-2 --name fogline-5min-fog-poll
   ```
2. Wait **~15 minutes** (two missing 5m evaluation periods).
3. Verify `fogline-stale-evaluations` enters **`In alarm`** and delivers an email to `fogline-ops-alerts`; capture screenshots of both.
4. Immediately re-enable the rule and verify an **`OK`** recovery alert:
   ```bash
   aws events enable-rule --region ap-southeast-2 --name fogline-5min-fog-poll
   ```
