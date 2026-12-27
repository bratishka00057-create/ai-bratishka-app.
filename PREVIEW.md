# AI Bratishka: isolated stabilization preview

Base main: d3ae38ad44308e0493a25925d58714b355370383.
Branch: preview/stabilization-20261226. Production must not be deployed from this branch.

## Included
- Dedicated transactional Durable Object to reserve/settle credits, free slots and job records; idempotent refunds and payment credit, per-user concurrency/cooldown/day limit plus global cap. Legacy KV user balances are lazily read by the new ledger, but production migration is NOT approved or verified.
- Secure task ownership, server task history and reconciliation of running jobs. Video results currently open in History rather than being automatically sent to Telegram. No guarantee of long-term artifact storage until object storage is configured.
- Active video effect and model routing, removed fabricated view counts. Unconnected models, VPN, chat and PRO indicated as unavailable. Fix video deficit observer loop and consent write ordering.
- New payment invoices blocked until correct Telegram Stars implementation is tested; legacy payment handler must undergo migration/replay verification before live release.
- Preview Worker configuration has a separate name, new Durable Object namespace, no production KV/token/credentials and explicitly disabled generation and webhook/setup routes. Do not copy production credentials. Deploy only to the separate Worker if authorized.

## Tests
Run `node --test tests/ledger.test.mjs` (8 deterministic tests with mock storage; no provider/network or money movement). Also run `node --check worker.js`, `node --check ledger.js`, and `node --check` for the modified client scripts.

## Production gates
- Verify Cloudflare Durable Object behavior in a real isolated Worker. Add a dedicated test KV binding and separate Telegram test bot credentials as needed, never reuse the live bot webhook. A public preview may be deployed without secrets but will not generate media.
- Run end-to-end sandbox/mock provider tests, then explicitly authorized limited live provider acceptance tests. Check ambiguous submit/attach failures and provider idempotency; possible supplier costs need reconciliation.
- Implement secure persistent media storage/expiry/deletion and restore Telegram delivery with retry and idempotent dispatch; verify provider artifact retention windows. Server task history is metadata only.
- Migrate balances, old payment receipts and pending legacy jobs with reconciliation and backup; keep production unchanged until reviewed. Implement Stars invoices/refunds and verify privacy/terms. Add schedule to approved non-preview config; preview intentionally has no cron or paid provider.
- Replace temporary emoji video and image cards with original licensed preview assets and tested prompts; verify on iPhone inside Telegram.

## Bounded generation queue (2026-12-27)
- Transactional queue in the existing SQLite Durable Object. Reserve -> preparing -> queued -> starting -> running -> terminal. Global in-flight limit 3 (configuration range 1–5); 100 nonterminal jobs across days; previous daily caps remain 100 total, 50 free and 25 per user, with max 2 nonterminal per user and 5-second cooldown. The configured cap is a cautious starting value, not a measured CyHub quota.
- Photo/video upload preparation happens before enqueue, only after reservation. Persist only bounded prompt/settings and provider upload references, not binary photo data. Delete queue payload on attachment, refund or uncertain transition; verify provider upload retention and pricing before activation. Limit covers generation submit, not upload concurrency.
- User gets immediate queue acknowledgement after preparation. Scheduler advances up to 3 per tick, with at most 5 provider status checks and 5 expiry transitions; signed client polling reads the ledger, not the provider (completed artifact fetch still requires provider). Queue selection is by acceptance timestamp among ready jobs.
- Explicit provider overload `429/too_many_active` has 3 delayed retries (30/60/120s), attempt fencing and a stable provider idempotency key. Explicit rejection or expiry before submission refunds once. Preparing timeout 5 min; queued timeout 30 min. Expired starting / running, ambiguous submission or unknown remote acceptance retain credit reservation and in-flight capacity for reconciliation rather than silently paying twice. Where remote ID is known, status is rechecked without resubmitting. Unknown remote IDs need an operator reconciliation workflow; do not activate for public use until that and provider contract/limits are verified. Admin-only private bot command `/queue` reports counts; not live in Preview.
- Preview still has GENERATION_ENABLED=0, PREVIEW_MODE=1, no production secrets, no cron. Separate sandbox/test Worker must enable its own schedule and mock provider before real testing. A later authorized production migration needs recovery runbook, alerting, an admin resolution workflow for uncertain jobs, provider file retention verification, budget checks and calibrated concurrency. Do not copy production credentials to public Preview.
- Local tests: 28 passed including existing profile/media/ledger checks. 1,000 parallel synthetic free reservations: 50 admitted, 950 rejected, 3 claimed and 47 queued. 200 simultaneous mixed paid HTTP submits with mock provider: 100 admitted, 100 rejected, all 100 admitted completed in 34 accelerated scheduler ticks, peak 3 active provider jobs. No real provider/Telegram requests, expenses or live Cloudflare performance measurement. Accelerated ticks are not actual elapsed time: under real workloads long waits can expire/refund, and concurrency and queue timeout must be calibrated.
