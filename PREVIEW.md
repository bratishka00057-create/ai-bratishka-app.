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
