// One globally coordinated Durable Object for monetary state. No KV read-modify-write.
export class GenerationLedger {
  constructor(state, env) { this.storage = state.storage; this.env = env; }
  async fetch(request) {
    const { cmd, ...a } = await request.json();
    try { return Response.json(await this.run(cmd, a)); }
    catch (e) { console.error("ledger error", e.message); return Response.json({ error: "ledger unavailable" }, { status: 503 }); }
  }
  async run(cmd, a) {
    const now = a.now || Date.now(), day = new Date(now).toISOString().slice(0, 10);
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
      const userKey = uid => "user:" + uid;
      const defaults = () => ({ free: 1, bal: 0, refs: 0 });
      const readUser = async (uid, seed) => {
        if (!validUid(uid)) throw Error("uid");
        let u = await tx.get(userKey(uid));
        if (u) return { user: u, isNew: false };
        u = seed ? { free: Math.max(0, Number(seed.free) || 0), bal: Math.max(0, Number(seed.bal ?? (seed.paid || 0)*30) || 0), refs: Math.max(0, Number(seed.refs) || 0) } : defaults();
        await tx.put(userKey(uid), u);
        return { user: u, isNew: !seed };
      };
      const save = (uid, user) => tx.put(userKey(uid), user);
      const putJob = async j => {
        await tx.put("job:" + j.id, j);
        await tx.put("hist:" + j.uid + ":" + String(j.ts).padStart(15,"0") + ":" + j.id, j);
        if (j.status === "starting" || j.status === "running") await tx.put("pending:" + j.id,j);
        else await tx.delete("pending:" + j.id);
      };
      if (cmd === "user") return readUser(a.uid, a.seed);
      if (cmd === "credit") {
        if (!Number.isSafeInteger(a.amount) || a.amount <= 0 || !a.key) throw Error("credit");
        const {user} = await readUser(a.uid, a.seed);
        if (await tx.get("credit:" + a.key)) return { user, duplicate: true };
        user.bal += a.amount;
        await save(a.uid, user); await tx.put("credit:" + a.key, true);
        return {user, duplicate:false};
      }
      if (cmd === "referral") {
        const { isNew } = await readUser(a.uid, a.seed);
        if (!isNew || !validUid(a.inviter) || a.uid === a.inviter) return {ok:false};
        const inviter = await tx.get(userKey(a.inviter)) || (a.inviterSeed ? (await readUser(a.inviter, a.inviterSeed)).user : null);
        if (!inviter || inviter.refs >= 10) return {ok:false};
        inviter.refs++; inviter.free++; await save(a.inviter, inviter); return {ok:true};
      }
      if (cmd === "reserve") {
        if (!validUid(a.uid) || !["photo","video"].includes(a.media) || ![30,36,45,170].includes(a.price) || !/^[a-zA-Z0-9-]{16,80}$/.test(a.id)) throw Error("reservation");
        const existing = await tx.get("job:" + a.id);
        if (existing) return existing.uid === a.uid ? {ok:false, reason:"duplicate", job:existing} : {ok:false,reason:"duplicate"};
        const {user} = await readUser(a.uid, a.seed);
        const active = Number(await tx.get("active:" + a.uid) || 0);
        const last = Number(await tx.get("last:" + a.uid) || 0);
        const dailyKey = "count:" + a.uid + ":" + day;
        const daily = Number(await tx.get(dailyKey) || 0);
        if (active >= 2 || now-last < 5000 || daily >= 25) return {ok:false,reason:"rate"};
        const globalKey = "daily:" + day, global = Number(await tx.get(globalKey)||0);
        if (global >= 100) return {ok:false,reason:"rate"};
        let kind = "paid", cost = a.price;
        const freeKey = "free:" + day, used = Number(await tx.get(freeKey)||0);
        if (a.admin) {kind="admin";cost=0;}
        else if (a.media==="photo" && a.price===30 && user.free>0 && used<50) {
          kind="free";cost=0;user.free--;await tx.put(freeKey,used+1);
        } else if (user.bal>=cost) user.bal-=cost;
        else return {ok:false,reason:user.free>0 && used>=50?"cap":"none"};
        await save(a.uid,user);
        const job={id:a.id,uid:a.uid,kind,cost,media:a.media,day,status:"starting",ts:now};
        await putJob(job);
        await tx.put("active:"+a.uid,active+1); await tx.put("last:"+a.uid,now);
        await tx.put(dailyKey,daily+1);await tx.put(globalKey,global+1);
        return {ok:true,job,left:a.admin?"безлимит (с лимитом запросов)":"баланс "+user.bal+" ₽"};
      }
      const j = await tx.get("job:" + a.id);
      if (!j || (a.uid && j.uid !== a.uid)) return null;
      if (cmd === "get") return j;
      if (cmd === "attach") {
        if (j.status !== "starting") return j;
        if (typeof a.remote !== "string" || !a.remote) throw Error("remote");
        j.remote=a.remote; j.status="running"; await putJob(j); return j;
      }
      if (cmd === "settle") {
        if (!["failed","succeeded"].includes(a.status)) throw Error("status");
        if (j.status!=="running" && j.status!=="starting") return j;
        const {user}=await readUser(j.uid);
        if (a.status==="failed") {
          if(j.kind==="paid") user.bal+=j.cost;
          if(j.kind==="free"){user.free++;const k="free:"+j.day;await tx.put(k,Math.max(0,Number(await tx.get(k)||0)-1));}
          await save(j.uid,user);
        }
        j.status=a.status;j.finished=now;
        await tx.put("active:"+j.uid,Math.max(0,Number(await tx.get("active:"+j.uid)||0)-1));
        await putJob(j);return j;
      }
      return null;
    });
  }
}
