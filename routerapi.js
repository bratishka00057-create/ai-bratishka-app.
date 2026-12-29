// Reviewed public API identifiers. Catalog entries are planned, not proof of live availability.
export const ROUTER_BASE="https://routerapi.ru/api/v1";
export const ROUTER_MODELS=Object.freeze({
  chat:Object.freeze([
    "openai/gpt-6.2-sol","anthropic/claude-sonnet-5.6","google/gemini-3.6-flash","deepseek/deepseek-v4-pro"
  ]),
  photo:Object.freeze(["google/gemini-nano-banana-3","black-forest-labs/flux-3-1-image","bytedance-seed/seedream-5-5"]),
  video:Object.freeze(["google/veo-3.1","kwaivgi/kling-v4.5-preview","runway/gen-4.5","runway/aleph-2"])
});
export const isChatModel=model=>ROUTER_MODELS.chat.includes(model);
export function routerChatRequest(cfg,messages,maxTokens){
  if(!isChatModel(cfg.model)||!Number.isInteger(maxTokens)||maxTokens<1||maxTokens>512)throw Error("unapproved chat configuration");
  if(typeof cfg.tag!=="string"||! /^[a-z0-9][a-z0-9._-]{0,63}$/.test(cfg.tag))throw Error("provider route not pinned");
  return {model:cfg.model,provider:{only:[cfg.tag]},messages,stream:false,max_tokens:maxTokens};
}
export function parseRouterChat(result,cfg){
  const text=result?.choices?.[0]?.message?.content,cost=result?.usage?.cost;
  if(result?.model!==cfg.model||result?.provider!==cfg.tag||typeof text!=="string"||!text.trim()||text.length>6000||
    typeof cost!=="number"||!Number.isFinite(cost)||cost<0||cost>100000)
    throw Error("unconfirmed response or billing");
  return {text:text.trim(),cost:Math.ceil(cost*100)};
}
