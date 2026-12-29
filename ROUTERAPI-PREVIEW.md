# AI Bratishka — RouterAPI, phase 1 (2026-12-29)

Separate branch based on preview/ai-chat-20261227 (2fad5f19d86b8b04bd8572e1ce1d92812428dae6).
Never publish this branch over main/production. The existing Worker, ledger, media queue, billing, and hero remain intact. No provider, payment, Telegram webhook, or real generation was invoked.

## Implemented
- Owner-only text-chat adapter for RouterAPI, replacing AiHere in this branch only.
- Allowed candidates: GPT-6.2 Sol, Claude Sonnet 5.6, Gemini 3.6 Flash, DeepSeek V4 Pro. One owner-configured model and one pinned upstream per trial; the UI is still a local demo in Preview. It is not a public multi-model chat yet.
- Requests capped at 512 output tokens, bounded input/response, no automatic retry/fallback, rejects unknown model/route/cost responses. Existing atomic chat budget reservation and pause-on-uncertainty/overspend unchanged. Reservation is not a provider-side hard limit; approved small isolated balance is also required.
- Home model descriptions identify planned photo/video versions; existing disabled controls and code routing preserved.
- Photo/video catalog IDs documented, but existing CyHub media adapter intentionally NOT replaced yet. No claims that RouterAPI photo/video generation works end to end.

## Owner trial — no activation without explicit approval
1. Create account on https://routerapi.ru/ and a separate key. Do not send key in chat, repository, or frontend. Keep it as a Worker secret named ROUTERAPI_API_KEY.
2. On an isolated test Worker with isolated Telegram bot, ledger and budget, verify GET /api/v1/models and GET /api/v1/public/models/{model_id}/variants, check balance and current billing. Choose verified tag and model, set CHAT_PROVIDER=routerapi, CHAT_MODEL, CHAT_PROVIDER_TAG. Set separately approved CHAT_RESERVE_KOPEKS, CHAT_DAILY_BUDGET_KOPEKS, CHAT_TOTAL_BUDGET_KOPEKS, CHAT_DAILY_REQUEST_LIMIT, CHAT_TOTAL_REQUEST_LIMIT. Use owner only. Preview forbids paid calls even if flags are accidentally set. A separate explicitly approved trial deployment is needed.
3. Before any real tests, confirm model ID, pinning and response provider/model fields, cost including reasoning/input, and approved upper bounds. If the provider omits any required response field the trial pauses; inspect billing instead of retrying.
4. Only after owner approves a small test budget and responses/cost match, implement public model choice and paid wallet accounting. Preserve independent trial budget. No production migration without approval.

## Media migration gates
- Verify Nano Banana 3 photo/edits (1K welcome, 2K/4K paid options), FLUX 3.1 Quality, Seedream 5.5, Veo 3.1 Quality audio, Kling 4.5, Runway Gen-4.5 and Aleph 2.0 separately with approved settings and exact cost. Media catalogs and routes do not by themselves guarantee availability or quality.
- Synchronous image responses vs async videos require different integration with existing durable queue; implement bounded artifacts, task ownership, immutable provider/model per job, no resubmit on unknown outcomes, reconciliation and paid user balance handling.
- Provider docs state failed async tasks are not automatically refunded, and fallback video pricing may not account for duration; no live media until these ambiguities are resolved.
- Do not add music/voice generation until route, quality, budget and rights are verified.

## Documentation
https://routerapi.ru/models
https://routerapi.ru/docs/guides/provider-selection
https://routerapi.ru/docs/guides/streaming-and-billing
https://routerapi.ru/docs/images/generation-basic
https://routerapi.ru/docs/multimodal/video

## Tests
Run node --test tests/routerapi.test.mjs; all 5 new mock-only tests pass.
Local source snapshot regression suite: node --test tests/*.mjs tests/*.cjs — 98/98 pass. Browser/real Worker and real provider not tested. No production deployment.
