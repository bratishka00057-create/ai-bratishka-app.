import {glasnaTrialCommand} from "./glasna-trial.js";
import {glasnaCommand} from "./glasna-check.js";
import {videoCheckCommand} from "./routerapi-video-check.js";
import {promoCommand} from "./promo.js";
import {adminAccountCommand,accountBlocked} from "./admin-controls.js";
import {chatCommand} from "./chat.js";
import {starsCommand} from "./stars.js";
import {rateCommand} from "./security.js";
import {runBackup,backupStatus,restoreIsolated,verifyIsolated,RECOVERY_FLAG} from "./backup.js";
import {supportCommand} from "./support.js";
import {budgetConfig,budgetStatus,budgetClosed,allocateBudget,latchBudget,claimAlert,finishAlert,alertStatus} from "./budget.js";
import {mediaCommand} from "./media.js";
// One globally coordinated Durable Object for monetary state. No KV read-modify-write.
export const BONUS_RULES = Object.freeze({ start: 1, perFriend: 1, maxFriends: 10, dailyFree: 50, freeAttemptsPerUser: 5, freeAttemptsDaily: 75, referralBurstThreshold: 10 });
export const QUEUE_RULES = Object.freeze({ maxPending:100, defaultConcurrent:3, maxConcurrent:5, maxAttempts:4, prepareMs:5*60_000, queueMs:30*60_000, startMs:2*60_000, runningMs:60*60_000 });
const nonterminal = j => ["preparing","queued","starting","running","uncertain"].includes(j.status);
const inFlight = j => ["starting","running","uncertain"].includes(j.status);
export const ADMIN_METRICS=Object.freeze(["users","accepted","photo","video","succeeded","failed","freeSucceeded","paidSucceeded","adminSucceeded","paidUsedRub","refundRub","payments","topupsRub","grantsRub","manualDebitsRub","referralBonuses","starsReceived","starsRefunded","starsRefunds","starsBalanceReversedRub"]);
const blankMetrics=()=>Object.fromEntries(ADMIN_METRICS.map(k=>[k,0]));
const metricsKey="admin:metrics:v1";
async function bumpMetrics(tx,day,now,delta){
  const total={since:now,...blankMetrics(),...(await tx.get(metricsKey)||{})};
  const dailyKey=metricsKey+":"+day,daily={...blankMetrics(),...(await tx.get(dailyKey)||{})};
  for(const [k,v] of Object.entries(delta)){if(!ADMIN_METRICS.includes(k)||!Number.isSafeInteger(v)||v<0)throw Error("metrics");total[k]+=v;daily[k]+=v;}
  await tx.put(metricsKey,total);await tx.put(dailyKey,daily);
}

// A separate daily attempt budget is never refunded. It protects the studio
// without expiring or consuming the customer's unused free credits.
const abuseDayKey=day=>"abuse:v1:day:"+day;
const abuseUserKey=uid=>"abuse:v1:free:"+uid;
const abuseRefKey=uid=>"abuse:v1:ref:"+uid;
async function dayCount(tx,key,day){const record=await tx.get(key);return record?.day===day?record.count:0;}
const emptyAbuse=()=>({freeAttempts:0,freeBlockedAccounts:0,referralLinks:0,referralBurstInviters:0});
async function abuseDay(tx,day,existingFree=0){
  const stored=await tx.get(abuseDayKey(day));
  return {...emptyAbuse(),...stored,freeAttempts:Math.max(existingFree,stored?.freeAttempts||0)};
}
async function bumpAbuse(tx,day,key,delta=1,existingFree=0){
  const a=await abuseDay(tx,day,existingFree);a[key]+=delta;await tx.put(abuseDayKey(day),a);
}
async function freeBlocked(tx,day,uid,existingFree){
  const key="abuse:v1:blocked:"+uid;
  if(await tx.get(key)!==day){await tx.put(key,day);await bumpAbuse(tx,day,"freeBlockedAccounts",1,existingFree);}
}
async function abuseStatus(tx,day,used){
  const stats=await abuseDay(tx,day,used);
  return {...stats,freeAttemptsLimit:BONUS_RULES.freeAttemptsDaily,freeAttemptsPerUser:BONUS_RULES.freeAttemptsPerUser,referralBurstThreshold:BONUS_RULES.referralBurstThreshold};
}

export class GenerationLedger {
  constructor(state, env) { this.storage = state.storage; this.env = env; }
  async fetch(request) {
    const { cmd, ...a } = await request.json();
    try { return Response.json(await this.run(cmd, a)); }
    catch (e) { console.error("ledger error", e.message); return Response.json({ error: "ledger unavailable" }, { status: 503 }); }
  }
  async run(cmd, a) {
    const now = a.now || Date.now(), day = new Date(now).toISOString().slice(0, 10);
    if(cmd==="backup:restore")return restoreIsolated(this.storage,this.env,a.day,now);
    if(cmd==="backup:verify")return verifyIsolated(this.storage,this.env);
    // Restored state is fenced even if recovery environment flags are removed.
    if(this.env?.RECOVERY_MODE==="1"||await this.storage.get(RECOVERY_FLAG))throw Error("isolated recovery ledger");
    if(cmd==="backup:run")return runBackup(this.storage,this.env,now);
    const validUid = v => /^\d{1,20}$/.test(String(v));
    if (cmd === "pending") {
      const rows = await this.storage.list({ prefix: "pending:", limit: 100 });
      return [...rows.values()];
    }
    if (cmd === "history") {
      if (!validUid(a.uid)) throw Error("uid");
      return [...(await this.storage.list({ prefix: "hist:" + a.uid + ":", reverse: true, limit: 50 })).values()];
    }
    return this.storage.transaction(async tx => {
      // Preview-only read-only connectivity probe: globally bounded even across POPs.
      if(cmd==="routerapi:probe"||cmd==="routerapi:probe:finish"){
        if(this.env?.PREVIEW_MODE!=="1"||!this.env?.ROUTERAPI_API_KEY)return {ok:false};
        const key="routerapi:probe:last:v1",resultKey="routerapi:probe:result:v1",last=await tx.get(key);
        if(cmd==="routerapi:probe:finish"){
          const r=a.result;
          const reasons=["ok","redirect","rejected","payment_required","rate_limited","unexpected_response","upstream_http","timeout","fetch_failed"];
          if(!Number.isFinite(last)||last!==a.attempt||!r||!reasons.includes(r.reason)||!["connected","provider_unavailable"].includes(r.status))return {ok:false};
          const httpStatus=Number.isInteger(r.httpStatus)&&r.httpStatus>=100&&r.httpStatus<=599?r.httpStatus:null;
          await tx.put(resultKey,{status:r.status,reason:r.reason,httpStatus,checkedAt:now,attempt:last});
          return {ok:true};
        }
        const result=await tx.get(resultKey)||null;
        if(Number.isFinite(last)&&now-last<300000)return {ok:false,result,retryAfter:Math.ceil((300000-(now-last))/1000)};
        await tx.put(key,now);return {ok:true,attempt:now};
      }
      if(cmd.startsWith("glasna:trial:"))return glasnaTrialCommand(tx,cmd,a,now,this.env);
      if(cmd==="glasna:check"||cmd==="glasna:check:finish")return glasnaCommand(tx,cmd,a,now,this.env);
      if(cmd==="routerapi:video-check"||cmd==="routerapi:video-check:finish")return videoCheckCommand(tx,cmd,a,now,this.env);
      if(cmd.startsWith("chat:"))return chatCommand(tx,cmd,a,now,this.env);
      if(cmd==="api:limit")return rateCommand(tx,a,now);
      if(cmd.startsWith("support:"))return supportCommand(tx,cmd,a,now);
      if(cmd==="admin:accounts"||cmd==="admin:account-change")return adminAccountCommand(tx,cmd,a,now,this.env,delta=>bumpMetrics(tx,day,now,delta));
      if(cmd==="admin:recheck"){
        if(!/^[A-Za-z0-9-]{16,80}$/.test(a.id||""))return {error:"id"};
        const j=await tx.get("job:"+a.id);
        if(!j)return {error:"not_found"};
        if(!["running","uncertain"].includes(j.status)||!j.remote)return {error:"ineligible"};
        if(j.adminCheckedAt&&now-j.adminCheckedAt<60_000)return {error:"rate"};
        j.adminCheckedAt=now;await tx.put("job:"+j.id,j);await tx.put("pending:"+j.id,j);return {ok:true,job:j};
      }
      if(cmd.startsWith("media:"))return mediaCommand(tx,cmd,a,now);
      if(cmd==="budget:pause")return latchBudget(tx,this.env,a.reason,now);
      if(cmd==="alert:finish")return finishAlert(tx,a.attempt,a.delivered);
      if(cmd==="alert:claim"){
        const rows=await tx.list({prefix:"pending:",limit:QUEUE_RULES.maxPending});
        const queue={preparing:0,queued:0,starting:0,running:0,uncertain:0};
        for(const j of rows.values())if(Object.hasOwn(queue,j.status))queue[j.status]++;
        return claimAlert(tx,this.env,day,now,queue,a.completed);
      }
      if(cmd==="admin:heartbeat"){
        await tx.put("admin:scheduler:v1",{ts:now,completed:a.completed===true});return {ok:true};
      }
      if(cmd==="admin:status"){
        const rows=await tx.list({prefix:"pending:",limit:QUEUE_RULES.maxPending});
        const queue={preparing:0,queued:0,starting:0,running:0,uncertain:0};
        for(const j of rows.values())if(Object.hasOwn(queue,j.status))queue[j.status]++;
        const total=await tx.get(metricsKey);
        const daily=await tx.get(metricsKey+":"+day);
        const freeUsed=Number(await tx.get("free:"+day)||0);
        return {day,timezone:"UTC",asOf:now,since:total?.since??null,total:total||blankMetrics(),daily:daily||blankMetrics(),queue,acceptedToday:Number(await tx.get("daily:"+day)||0),freeUsedToday:freeUsed,antiAbuse:await abuseStatus(tx,day,freeUsed),backup:await backupStatus(tx,this.env),dailyLimit:100,freeDailyLimit:BONUS_RULES.dailyFree,pendingLimit:QUEUE_RULES.maxPending,archiveBytes:Number(await tx.get("cloud-total")||0),scheduler:await tx.get("admin:scheduler:v1")||null,budget:await budgetStatus(tx,this.env,day),alert:await alertStatus(tx)};
      }
      const userKey = uid => "user:" + uid;
      const defaults = () => ({ free: BONUS_RULES.start, bal: 0, refs: 0, pendingRefs: 0 });
      const readUser = async (uid, seed) => {
        if (!validUid(uid)) throw Error("uid");
        let u = await tx.get(userKey(uid));
        // Count distinct accounts touched after metrics rollout, not historical registrations.
        if(!await tx.get("admin:seen:v1:"+uid)){await tx.put("admin:seen:v1:"+uid,true);await bumpMetrics(tx,day,now,{users:1});}
        if (u) return { user: u, isNew: false };
        u = seed ? { free: Math.max(0, Number(seed.free) || 0), bal: Math.max(0, Number(seed.bal ?? (seed.paid || 0)*30) || 0), refs: Math.max(0, Number(seed.refs) || 0), pendingRefs: 0 } : defaults();
        await tx.put(userKey(uid), u);
        return { user: u, isNew: !seed };
      };
      const save = (uid, user) => tx.put(userKey(uid), user);
      if(cmd.startsWith("promo:"))return promoCommand(tx,cmd,a,now,this.env,{readUser,save,blocked:uid=>accountBlocked(tx,uid)});
      if(cmd.startsWith("stars:"))return starsCommand(tx,cmd,a,now,{readUser,save,bump:delta=>bumpMetrics(tx,day,now,delta)});
      const putJob = async j => {
        await tx.put("job:" + j.id, j);
        await tx.put("hist:" + j.uid + ":" + String(j.ts).padStart(15,"0") + ":" + j.id, j);
        if (nonterminal(j)) await tx.put("pending:" + j.id,j);
        else await tx.delete("pending:" + j.id);
      };
      if (cmd === "claim") {
        const b=await budgetStatus(tx,this.env,day),cfg=budgetConfig(this.env);if(budgetClosed(b)||b.totalAllocated>b.totalLimit||b.dailyAllocated>b.dailyLimit)return null;
        const configured=Number(this.env?.MAX_CONCURRENT_GENERATIONS);
        const limit=Number.isInteger(configured)&&configured>=1&&configured<=QUEUE_RULES.maxConcurrent?configured:QUEUE_RULES.defaultConcurrent;
        const jobs=[...(await tx.list({prefix:"pending:",limit:QUEUE_RULES.maxPending})).values()];
        if(jobs.filter(inFlight).length>=limit)return null;
        const j=jobs.filter(j=>j.status==="queued"&&Number.isSafeInteger(j.budgetKopeks)&&j.budgetKopeks>0&&cfg.costs[j.budgetPrice]>0&&j.budgetKopeks>=cfg.costs[j.budgetPrice]&&(j.nextAttempt||0)<=now&&now-j.ts<QUEUE_RULES.queueMs).sort((a,b)=>a.ts-b.ts||a.id.localeCompare(b.id))[0];
        if(!j)return null;
        const payload=await tx.get("payload:"+j.id);
        if(!payload)throw Error("missing queue payload");
        j.status="starting";j.started=now;j.attempt=(j.attempt||0)+1;
        await putJob(j);
        return {...j,payload};
      }
      if (cmd === "user") {
        const result=await readUser(a.uid,a.seed);
        return {...result,freeAttemptsToday:await dayCount(tx,abuseUserKey(a.uid),day),freeAttemptsLimit:BONUS_RULES.freeAttemptsPerUser};
      }
      if (cmd === "credit") {
        if (!Number.isSafeInteger(a.amount) || a.amount <= 0 || !a.key) throw Error("credit");
        const {user} = await readUser(a.uid, a.seed);
        if (await tx.get("credit:" + a.key)) return { user, duplicate: true };
        user.bal += a.amount;
        await save(a.uid, user); await tx.put("credit:" + a.key, true);
        if(String(a.key).startsWith("pay:"))await bumpMetrics(tx,day,now,{payments:1,topupsRub:a.amount});
        else if(String(a.key).startsWith("grant:"))await bumpMetrics(tx,day,now,{grantsRub:a.amount});
        return {user, duplicate:false};
      }
      if (cmd === "referral") {
        const uid = String(a.uid), inviterId = String(a.inviter);
        const { isNew, user } = await readUser(uid, a.seed);
        if (!isNew || !validUid(inviterId) || uid === inviterId || uid===String(this.env?.ADMIN_ID||"") || await tx.get("referral:resolved:v1:"+uid)) return {ok:false};
        const inviter = await tx.get(userKey(inviterId)) || (a.inviterSeed ? (await readUser(inviterId, a.inviterSeed)).user : null);
        if (!inviter || inviter.refs >= BONUS_RULES.maxFriends) return {ok:false};
        // Link once at first registration, credit only after first successful generation.
        user.referrer = inviterId;
        inviter.pendingRefs = (inviter.pendingRefs || 0) + 1;
        await save(uid, user);
        await save(inviterId, inviter);
        await bumpAbuse(tx,day,"referralLinks",1,Number(await tx.get("free:"+day)||0));
        const refKey=abuseRefKey(inviterId),refCount=await dayCount(tx,refKey,day)+1;
        await tx.put(refKey,{day,count:refCount});
        if(refCount===BONUS_RULES.referralBurstThreshold)await bumpAbuse(tx,day,"referralBurstInviters");
        return {ok:true,pending:true};
      }
      if (cmd === "reserve") {
        if (!validUid(a.uid) || !["photo","video"].includes(a.media) || ![30,36,45,170].includes(a.price) || !/^[a-zA-Z0-9-]{16,80}$/.test(a.id)) throw Error("reservation");
        const existing = await tx.get("job:" + a.id);
        if (existing) return existing.uid === a.uid ? {ok:false, reason:"duplicate", job:existing} : {ok:false,reason:"duplicate"};
        if(await accountBlocked(tx,a.uid))return {ok:false,reason:"blocked"};
        const {user} = await readUser(a.uid, a.seed);
        const active = Number(await tx.get("active:" + a.uid) || 0);
        const last = Number(await tx.get("last:" + a.uid) || 0);
        const dailyKey = "count:" + a.uid + ":" + day;
        const daily = Number(await tx.get(dailyKey) || 0);
        if (active >= 2 || now-last < 5000 || daily >= 25) return {ok:false,reason:"rate"};
        const globalKey = "daily:" + day, global = Number(await tx.get(globalKey)||0);
        if (global >= 100) return {ok:false,reason:"rate"};
        if((await tx.list({prefix:"pending:",limit:QUEUE_RULES.maxPending})).size>=QUEUE_RULES.maxPending)return {ok:false,reason:"queue_full"};
        let kind = "paid", cost = a.price;
        const freeKey = "free:" + day, used = Number(await tx.get(freeKey)||0);
        let userFreeAttempts=0;
        if (a.admin) {kind="admin";cost=0;}
        else if (a.media==="photo" && a.price===30 && user.free>0) {
          // A quoted free attempt must never silently become a paid one.
          userFreeAttempts=await dayCount(tx,abuseUserKey(a.uid),day);
          const stats=await abuseDay(tx,day,used);
          if(userFreeAttempts>=BONUS_RULES.freeAttemptsPerUser){await freeBlocked(tx,day,a.uid,used);return {ok:false,reason:"free_user_cap"};}
          if(stats.freeAttempts>=BONUS_RULES.freeAttemptsDaily){await freeBlocked(tx,day,a.uid,used);return {ok:false,reason:"free_attempt_cap"};}
          if (used >= BONUS_RULES.dailyFree) return {ok:false,reason:"cap"};
          kind="free";cost=0;user.free--;
        } else if (a.requireFree) return {ok:false,reason:"free_empty"};
        else if (!user.starsPaymentReview && user.bal>=cost) user.bal-=cost;
        else return {ok:false,reason:"none"};
        const allocation=await allocateBudget(tx,this.env,day,a.media,a.price);
        if(!allocation.ok)return allocation;
        if(kind==="free"){
          await bumpAbuse(tx,day,"freeAttempts",1,used);
          await tx.put(abuseUserKey(a.uid),{day,count:userFreeAttempts+1});
          await tx.put(freeKey,used+1);
        }
        await save(a.uid,user);
        const job={id:a.id,uid:a.uid,kind,cost,media:a.media,day,status:"preparing",ts:now,budgetKopeks:allocation.amount,budgetPrice:a.price,budgetDay:allocation.day};
        await putJob(job);
        await tx.put("active:"+a.uid,active+1); await tx.put("last:"+a.uid,now);
        await tx.put(dailyKey,daily+1);await tx.put(globalKey,global+1);
        await bumpMetrics(tx,day,now,{accepted:1,[a.media]:1});
        return {ok:true,job,left:a.admin?"безлимит (с лимитом запросов)":"баланс "+user.bal+" ₽"};
      }
      const j = await tx.get("job:" + a.id);
      if (!j || (a.uid && j.uid !== a.uid)) return null;
      if (cmd === "get") return j;
      if (cmd === "enqueue") {
        if(j.status!=="preparing")return j;
        const payload=a.payload;
        if(!payload||!["banana_pro","kling_pro"].includes(payload.model)||!payload.settings||JSON.stringify(payload).length>20_000)throw Error("queue payload");
        if((j.media==="photo")!==(payload.model==="banana_pro"))throw Error("media mismatch");
        await tx.put("payload:"+j.id,payload);
        j.status="queued";j.nextAttempt=now;await putJob(j);return j;
      }
      if (cmd === "retry") {
        if(j.status!=="starting"||j.attempt!==a.attempt)return j;
        if(j.attempt>=QUEUE_RULES.maxAttempts)throw Error("retry exhausted");
        j.status="queued";j.nextAttempt=now+Math.min(120_000,30_000*2**(j.attempt-1));await putJob(j);return j;
      }
      if (cmd === "uncertain") {
        if(!["starting","running"].includes(j.status)||j.status!==a.expectedStatus||j.attempt!==a.attempt)return j;
        if(j.status==="starting")await latchBudget(tx,this.env,"submission_unknown",now);
        j.status="uncertain";await tx.delete("payload:"+j.id);await putJob(j);return j;
      }
      if (cmd === "attach") {
        if (j.status !== "starting" || j.attempt!==a.attempt) return j;
        if (typeof a.remote !== "string" || !a.remote) throw Error("remote");
        j.remote=a.remote; j.status="running";j.runningSince=now;await tx.delete("payload:"+j.id); await putJob(j); return j;
      }
      if (cmd === "settle") {
        if (!["failed","succeeded"].includes(a.status)) throw Error("status");
        if(!nonterminal(j))return j;
        if(a.expectedStatus&&j.status!==a.expectedStatus)return j;
        if(a.attempt!=null&&j.attempt!==a.attempt)return j;
        if(j.status==="uncertain"&&!a.reconciled)return j;
        if(a.status==="succeeded"&&!["running","uncertain"].includes(j.status))return j;
        if(a.status==="failed"&&a.pauseReason)await latchBudget(tx,this.env,a.pauseReason,now);
        const {user}=await readUser(j.uid);
        if (a.status==="failed") {
          if(j.kind==="paid") user.bal+=j.cost;
          if(j.kind==="free"){user.free++;const k="free:"+j.day;await tx.put(k,Math.max(0,Number(await tx.get(k)||0)-1));}
          await save(j.uid,user);
        }
        let awardedTo = null;
        if (a.status === "succeeded" && user.referrer && j.kind!=="admin") {
          const inviterId = user.referrer;
          const resolvedKey="referral:resolved:v1:"+j.uid;
          const alreadyResolved=await tx.get(resolvedKey);
          // Independent one-time settlement record, even if a stale user record
          // ever contains a previously consumed referral link.
          await tx.put(resolvedKey,true);
          delete user.referrer;
          await save(j.uid,user);
          const inviter = await tx.get(userKey(inviterId));
          if (inviter && inviterId!==j.uid && !alreadyResolved) {
            inviter.pendingRefs = Math.max(0,(inviter.pendingRefs || 0)-1);
            if (inviter.refs < BONUS_RULES.maxFriends) {
              inviter.refs++;
              inviter.free += BONUS_RULES.perFriend;
              awardedTo = inviterId;
            }
            await save(inviterId,inviter);
          }
        }
        j.status=a.status;j.finished=now;if(a.status==="succeeded"&&typeof a.archive==="string")j.archive=a.archive;await tx.delete("payload:"+j.id);
        await tx.put("active:"+j.uid,Math.max(0,Number(await tx.get("active:"+j.uid)||0)-1));
        await putJob(j);
        // Only a valid terminal transition increments metrics. Legacy unsettled jobs
        // may finish after rollout, so accepted and settled are event counts.
        const delta=a.status==="succeeded"?{succeeded:1,[j.kind+"Succeeded"]:1,...(j.kind==="paid"?{paidUsedRub:j.cost}:{}),...(awardedTo?{referralBonuses:1}:{})}:{failed:1,...(j.kind==="paid"?{refundRub:j.cost}:{})};
        await bumpMetrics(tx,day,now,delta);
        // Delivery hint only for the transition, never replayed on duplicate settles.
        return awardedTo ? {...j,awardedTo} : j;
      }
      return null;
    });
  }
}

