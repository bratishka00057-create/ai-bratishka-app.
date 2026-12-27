// Transactional, bounded inbox. The caller authenticates the user/admin.
const statuses=["open","answered","closed"];
const uidValid=v=>typeof v==="string"&&/^\d{1,20}$/.test(v);
const idValid=v=>typeof v==="string"&&/^[A-Za-z0-9_-]{16,100}$/.test(v);
const index=t=>"support:idx:"+t.status+":"+String(t.updated).padStart(16,"0")+":"+t.uid;
const summary=t=>({uid:t.uid,status:t.status,updated:t.updated});
const view=t=>t?{...summary(t),list:t.list}:{status:null,list:[]};
export async function supportCommand(tx,cmd,a,now){
  if(cmd==="support:list"){
    if(a.status!=="all"&&!statuses.includes(a.status))return {error:"status"};
    const items=[];
    for(const s of a.status==="all"?statuses:[a.status]){
      items.push(...(await tx.list({prefix:"support:idx:"+s+":",reverse:true,limit:50})).values());
    }
    return {items:items.sort((x,y)=>y.updated-x.updated).slice(0,50)};
  }
  if(!uidValid(a.uid))return {error:"uid"};
  const key="support:thread:"+a.uid;
  let t=await tx.get(key);
  async function save(old){
    if(old)await tx.delete(old);
    await tx.put(key,t);await tx.put(index(t),summary(t));
  }
  if(!t&&Array.isArray(a.legacy)){
    const list=a.legacy.slice(-40).filter(x=>x&&["user","admin"].includes(x.f)&&typeof x.t==="string"&&Number.isSafeInteger(x.ts)&&x.ts>0&&x.ts<=now).map(x=>({f:x.f,t:x.t.slice(0,1000),ts:x.ts}));
    if(list.length){
      const last=list.at(-1);
      t={uid:a.uid,status:last.f==="admin"?"answered":"open",updated:last.ts,list,seen:[],lastUser:list.filter(x=>x.f==="user").at(-1)?.ts||0};
      await save();
    }
  }
  if(cmd==="support:thread")return view(t);
  if(cmd==="support:user"||cmd==="support:reply"){
    const admin=cmd==="support:reply";
    if(!idValid(a.id)||typeof a.text!=="string"||a.text.length<(admin?1:5)||a.text.length>1000)return {error:"message"};
    if(admin&&!t)return {error:"not_found"};
    const existing=t?.seen.find(x=>x.id===a.id&&x.f===(admin?"admin":"user"));
    if(existing)return {ok:true,duplicate:true,status:t.status,delivery:t.list.find(x=>x.id===a.id&&x.f===existing.f)?.delivery};
    if(admin&&t.status==="closed")return {error:"closed"};
    if(!admin&&t?.lastUser&&now-t.lastUser<60_000)return {error:"rate"};
    const prev=t?index(t):null;
    t=t||{uid:a.uid,status:"open",updated:now,list:[],seen:[],lastUser:0};
    const f=admin?"admin":"user";
    t.status=admin?"answered":"open";t.updated=now;
    t.list.push({f,t:a.text,ts:now,id:a.id,...(admin?{delivery:"pending"}:{})});
    t.list=t.list.slice(-40);t.seen.push({id:a.id,f});t.seen=t.seen.slice(-80);
    if(!admin)t.lastUser=now;
    await save(prev);
    let notify=false;
    if(!admin){
      const bucket=Math.floor(now/300_000);
      const old=await tx.get("support:notify");
      const count=old?.bucket===bucket?old.count:0;
      if(count<10){await tx.put("support:notify",{bucket,count:count+1});notify=true;}
    }
    return {ok:true,status:t.status,notify};
  }
  if(!t)return {error:"not_found"};
  if(cmd==="support:status"){
    if(!["close","reopen"].includes(a.action))return {error:"status"};
    const next=a.action==="close"?"closed":"open";
    if(t.status!==next){const prev=index(t);t.status=next;t.updated=now;await save(prev);}
    return {ok:true,status:t.status};
  }
  if(cmd==="support:delivery"){
    const m=t.list.find(x=>x.f==="admin"&&x.id===a.id);
    if(m?.delivery==="pending"){m.delivery=a.delivered===true?"sent":"failed";await tx.put(key,t);}
    return {ok:true,delivery:m?.delivery};
  }
  return {error:"command"};
}
