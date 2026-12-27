# AI Bratishka — chat preview (27 Dec 2026)
Base: preview/telegram-stars-refunds-20261227.

## Implemented
- Dark/gold modal chat accessible from existing home section, quick starts for photo prompts, videos and advertising, in-memory dialogue, copy and reset. The hero, other sections, template assets, Stars, VPN and production settings are unchanged except explicitly disabled chat flags. The misleading "ChatGPT-6" placeholder is renamed "AI-чат" until a model is confirmed.
- Preview reads /api/chat status, allows an explicitly labeled local prompt constructor; no AI request in demo. Non-Preview clients see disabled state until authorized owner trial.
- AiHere adapter: POST https://api.aihere.ru/api/v1/chats/completions, nonstream, server-selected model, max 512 output tokens, bounded response, request deadline, no auto retry. Response uses content and cost_rub per current provider docs.
- Only Telegram-authenticated owner may access paid trial. Requires explicitly enabled CHAT_OWNER_TRIAL_ENABLED, AIHERE_API_KEY, CHAT_MODEL, CHAT_RESERVE_KOPEKS, CHAT_DAILY_BUDGET_KOPEKS, CHAT_TOTAL_BUDGET_KOPEKS, CHAT_DAILY_REQUEST_LIMIT and CHAT_TOTAL_REQUEST_LIMIT. No settings/price assumptions or key have been added. Preview always denies provider call.
- Dedicated atomic ledger reservation and order deduplication, one in-flight request, daily/total attempt and conservative cost reservations. Actual cost is recorded after provider response. On ambiguous result or cost above estimate, trial pauses without retry. A crash may leave an active reservation; do not unlock without reconciliation. Provider charge is not a guaranteed hard cap; confirm model pricing and provider-side controls before enabling.
- Dialogue text is in browser session memory only and is cleared on close/reset; no server transcript or local storage. Once enabled and sent, content is transmitted to AiHere. Request metadata/cost are stored in ledger. No public consumer chat or billing enabled.

## Checks
- node --test chat.test.mjs — 5 groups, mocked provider, no real requests.
- node --check public/ai-chat.js worker.js ledger.js chat.js (run separately). UI browser fixture chat-ui.test.mjs requires Playwright + Chromium; this environment has no executable Chromium, so UI visual test has not run. Verify in mobile Preview before release.
- Official documentation: https://api.aihere.ru/about/chat/completions.
- Before activation: select approved model and tariff, verify API/terms/privacy, model output shape and actual costs, test real transactional storage and mobile UI, owner approval of expenses, design public user billing and rate limits. No production changes.

## Preview publication
- 27 Dec 2026: trigger isolated Cloudflare Preview build after selecting this branch; no runtime configuration or application code changes in this commit.
