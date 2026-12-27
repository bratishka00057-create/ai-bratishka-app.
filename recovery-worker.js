// Separate, normally undeployed, offline recovery runner.
// Never use the production ledger namespace or main Worker configuration.
export {GenerationLedger} from "./ledger.js";
export default {
  fetch(){return new Response("Not found",{status:404});},
  async scheduled(event,env,ctx){
    if(env.PREVIEW_MODE!=="1"||env.RECOVERY_MODE!=="1"||env.BACKUP_RESTORE_ENABLED!=="1"||env.GENERATION_ENABLED!=="0"||env.BOT_TOKEN||env.CYHUB_API_KEY||env.MEDIA_STORE||env.LIMITS||!env.LEDGER)return;
    ctx.waitUntil((async()=>{
      try{
        const stub=env.LEDGER.get(env.LEDGER.idFromName("isolated-restore-v1"));
        const call=async(cmd,args={})=>{
          const r=await stub.fetch("https://ledger.internal/command",{method:"POST",body:JSON.stringify({cmd,...args})});
          if(!r.ok)throw Error("recovery command failed");return r.json();
        };
        const r=await call("backup:restore",{day:env.BACKUP_RESTORE_DAY});
        if(!r.ok&&r.reason!=="not_empty"){console.error("Recovery not completed");return;}
        const verified=await call("backup:verify");
        if(!verified.ok||verified.day!==env.BACKUP_RESTORE_DAY){console.error("Recovery verification failed");return;}
        console.log("Isolated backup restored and verified, records:",verified.keys);
      }catch{console.error("Recovery failed");}
    })());
  }
};
