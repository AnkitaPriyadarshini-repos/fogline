# Optional Verified Screenshots for `/evidence`

The `/evidence` route checks this directory at request/render time and renders ONLY screenshots that actually exist on disk (missing files are omitted cleanly without broken `<img>` tags or build errors).

Expected optional filenames (commit when ready after your AWS drills & same-session capture):
- `alert-email-and-dashboard.png` — Same-session capture showing the live dashboard `Execution Trace` (`snsMessageId` + IST times) alongside the matching Gmail `[FOGLINE ALERT]` email.
- `alarm-dlq-firing.png` — CloudWatch `fogline-evaluator-dlq-depth` (`In alarm`) + SQS DLQ message during owner DLQ drill (ops email cropped/blurred).
- `alarm-stale-firing.png` — CloudWatch `fogline-stale-evaluations` (`In alarm` > 600s `BREACHING`) + `fogline-ops-alerts` email (ops email cropped/blurred).
- `verify-live-pass.png` — Terminal capture showing green `PASS:` lines from `bash scripts/verify-live.sh "https://main.dy3m6l0h1cobn.amplifyapp.com"`.
