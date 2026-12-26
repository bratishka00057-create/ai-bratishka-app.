# Welcome and referral bonus — Preview only

Production main inspected read-only: legacy KV logic granted one photo to each new user and one per invited Telegram user on /start (10 rewarded invitees, 50 free attempts/day). KV read/modify/write was not atomic. Preview already uses a globally coordinated Durable Object; this change adds transactional qualification.

- One free 1K photo at first registration, legacy KV balances/counters seeded without resetting. New referrals attach once from private /start ref_<id>. Self, repeat, existing and nonexistent inviter referrals cannot qualify.
- Reward once, after invitee's first successfully completed and artifact-checked generation. Failed work does not qualify. `refs` counts rewarded friends; `pendingRefs` counts invited friends waiting for a successful work. 10 rewarded friends per inviter; previously granted bonuses remain unchanged.
- 50 free photo attempts/day across service (UTC), free credit restored on failure; 100 total reservations/day remains unchanged. Free attempt quotes cannot fall back to paid balance. 2K/4K and video remain paid. At daily free cap a holder of a free 1K credit must wait; paid 2K/4K remain available.
- Profile and Telegram commands describe qualifying action, progress and remaining attempts. Bonus notification best-effort; credit is independent of notification delivery.
- No production migration/deploy, bot webhook, provider calls, payment or real user account testing in isolated Preview. Tests use synthetic IDs and in-memory transactional storage; multiple distinct Telegram accounts cannot be completely prevented from abusing referrals. Before production migration confirm existing ledger seeds and pending job reconciliation.
- Tests: 19 passing (14 ledger/worker + 5 media), including duplicate, concurrency, cap, refund, legacy seed, free quote and disabled Preview endpoints.
