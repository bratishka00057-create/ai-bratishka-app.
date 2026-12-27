# Telegram Stars — isolated implementation draft
Base: preview/stabilization-20261226. No production deployment or real payments.

## Implemented
- Server-owned packages from STARS_PACKS_JSON (empty/unset by default); existing internal ledger balances are not migrated.
- `/buy`, existing deep link `?start=buy`, `/pay <configured package>` and private-chat callbacks.
- Telegram XTR invoice, no third-party payment provider token. Order created in Durable Object with owner, amount, expiry, UUID and checkout state.
- Reject mismatches, replay and expired/used invoice; only successful_payment can add funds. Credits and metrics committed in same ledger transaction with charge ID dedupe.
- Payment webhook waits for processing and returns an error on transient ledger failure so Telegram can retry.
- `/paysupport` routes to support, old RUB receipt handling preserved (no new RUB invoices).
- Preview denies its webhook and STARS_PAYMENTS_ENABLED is explicitly 0. No production secrets or actual rates.

## Validation
`node --test stars.test.mjs`: simulated Telegram outbound calls and in-memory ledger only. The test mapping of 100 balance units to 50 Stars is arbitrary test data, NOT a tariff. No API calls, money, or messages sent to real Telegram.

## Required before activation
1. Confirm provider, real net revenue per Star, taxes/fees, generation costs and package rates; do not assume RUB to XTR exchange rate. Decide final wallet terminology and publish terms.
2. Build an admin reconciliation/receipt review and a safe refundStarPayment flow including adjustment of unused credits, handling already-spent balances and duplicate refunds. Current draft does not implement external refunds; do not enable paid checkout yet.
3. Validate Telegram Stars test environment and actual Durable Object transactional behavior/replay/failure under concurrency. Verify webhook subscription settings include pre_checkout_query and message. Test support, terms, complete purchase, payment recovery and refund with test funds only.
4. Confirm explicit user approval before any production change. Preserve backups and monitor.
Official docs: https://core.telegram.org/bots/payments-stars and https://core.telegram.org/bots/api

## Stage 2 — owner payment journal and refunds (27 Dec 2026)
- Owner-only `/api/admin/payments`; admin UI includes Stars received/refunded, internal balance reversals, up to 50 recent paid orders, exact order lookup and up to 50 review records. No net-profit estimate.
- Invoice and refund flags independently default to off. Preview returns 503 for real payment data. Owner's explicit confirmation is required for refund actions.
- Full refund only: atomically reserve equivalent available internal balance, then send a single refundStarPayment request. Ledger status is immutable against repeated refund requests. On ambiguous result hold remains, marked for review; do not retry or release it based on absence of evidence.
- Confirmed refund updates and positive matching outgoing transaction from getStarTransactions (last 100 entries only) can settle the same held order idempotently. Absence of a transaction is not proof of failure. Unknown receipts are recorded for owner review. An externally confirmed refund with insufficient available balance blocks further paid generation; once enough balance exists, owner can explicitly reconcile it without another external refund.
- Tests: `node --test stars.test.mjs`, 9 test groups using fake in-memory storage and mocked Telegram calls; no real calls. Includes owner authentication, disabled flags, amount and identity validation, duplicate payments/refunds, ambiguous response, positive reconciliation, external refund and metric migration.
- Stage 1's requirement to build the refund flow is addressed in code, but still not production-ready. Must verify actual Durable Object transactional behavior, real Telegram test environment, mobile admin UI, provider economics, billing terms/chargebacks, historical transaction pagination and manual reconciliation of unknown receipts/failed or old ambiguous refunds. No automatic release on missing evidence. Actual Stars purchase/refund remains disabled until owner approval.
