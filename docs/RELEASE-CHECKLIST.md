# Fogline Final Release Checklist & Rollback Runbook

> **Push Policy:** Two pushes only: Push 1 = polish, Push 2 = screenshots + video link; no code changes after Push 1.

---

## Release Checklist

- [ ] Amplify build job `SUCCEEDED` on `main` (`ap-southeast-2`)
- [ ] `WEBHOOK_SECRET` rotated and `UI_ACTION_SECRET` set cleanly in Amplify Hosting environment variables
- [ ] `OPS_EMAIL` set and confirmed on `fogline-ops-alerts` (passenger `fogline-alerts` subscription active)
- [ ] `bash scripts/verify-live.sh "https://main.dy3m6l0h1cobn.amplifyapp.com"` exits `0` (`PASS`)
- [ ] Alarm & DLQ proofs executed (`docs/PROVE-ALARMS.md`), `fogline-evaluator-dlq` purged, `ENABLE_DLQ_TEST` removed, and Amplify redeployed
- [ ] Scenario reset / re-anchored shortly before recording (never re-anchored mid-take)
- [ ] Same-session `alert-email-and-dashboard.png` and optional alarm/verify screenshots placed under `public/evidence/` (ops & personal email addresses cropped)
- [ ] Demo video recorded following `docs/DEMO-SCRIPT.md` and verified signed-out in an incognito window
- [ ] `TODO: [ADD_YOUTUBE_URL_AFTER_RECORDING]` replaced with final YouTube URL in `README.md` and `docs/SUBMISSION.md` (Push 2)
- [ ] `/`, `/judge`, and `/evidence` spot-checked on a mobile phone (360px+)
- [ ] Repository confirmed public & clean; `docs/SUBMISSION.md` copy pasted into the hackathon form and submitted at least 2 hours before the deadline

---

## Safe Rollback Procedure (After Any Push)

If a release issue appears after pushing to `origin/main`, **a `git reset --hard` must never be used after pushing** (never rewrite pushed history or force-push branches/tags). Use one of the two safe rollback paths instead:

- **(a)** **Redeploy the last successful Amplify job** directly from the AWS Amplify Console (`main -> Deployments -> Redeploy this version`).
- **(b)** **`git revert` the merge/commit range and push forward cleanly:**
  ```bash
  git checkout main
  git revert --no-edit <commit-or-range>
  git push origin main
  ```
