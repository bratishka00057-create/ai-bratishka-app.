import test from "node:test";
import assert from "node:assert/strict";
import {glasnaTrialCommand,glasnaTrial,validatedPayload} from "../glasna-trial.js";
const env={PREVIEW_MODE:"1",GENERATION_ENABLED:"0",GLASNA_API_KEY:"fake",GLASNA_TEST_TOKEN:"a".repeat(48),LEDGER:{}};
function mem(){const m=new Map();return {get:k=>m.get(k),put:(k,v)=>m.set(k,v)};}
test("one-shot trial is disabled in production, without token and above quote ceiling",async()=>{
 const tx=mem();
 for(const e of [{...env,PREVIEW_MODE:"0"},{...env,GENERATION_ENABLED:"1"},{...env,GLASNA_TEST_TOKEN:""}])assert.equal((await glasnaTrialCommand(tx,"glasna:trial:claim",{quote:31.03},1,e)).ok,false);
 assert.equal((await glasnaTrialCommand(tx,"glasna:trial:claim",{quote:32.01},1,env)).ok,false);
 assert.equal((await glasnaTrialCommand(tx,"glasna:trial:claim",{quote:31.03},1,env)).ok,true);
 assert.equal((await glasnaTrialCommand(tx,"glasna:trial:claim",{quote:31.03},2,env)).ok,false);
 await glasnaTrialCommand(tx,"glasna:trial:finish",{result:{id:"vid_123",status:"queued",reserved_rub:31.03}},3,env);
 assert.equal((await glasnaTrialCommand(tx,"glasna:trial:read",{},4,env)).poll,true);
 assert.equal((await glasnaTrialCommand(tx,"glasna:trial:read",{},5,env)).poll,false);
 assert.equal((await glasnaTrialCommand(tx,"glasna:trial:poll",{result:{id:"another",status:"completed"}},6,env)).ok,false);
 assert.equal((await glasnaTrialCommand(tx,"glasna:trial:poll",{result:{id:"vid_123",status:"completed",cost_rub:31.03,data:[{url:"https://media.example/video.mp4"}]}},6,env)).job.costRub,31.03);
});
test("no token or unapproved files cannot access provider or paid trial",async()=>{
 const tx=mem(), ledger=async(e,cmd,args={})=>glasnaTrialCommand(tx,cmd,args,1,e);
 let calls=0;const old=globalThis.fetch;globalThis.fetch=async()=>{calls++;throw Error("unexpected");};
 try{
  assert.equal((await glasnaTrial(new Request("https://test/api/glasna-trial"),env,ledger)).status,403);
  const headers={"X-Test-Access":env.GLASNA_TEST_TOKEN};
  assert.equal((await glasnaTrial(new Request("https://test/api/glasna-trial",{headers}),env,ledger)).status,200);
  const body=new FormData();for(const n of ["IMG_4871.jpeg","IMG_4873.jpeg","IMG_4880.jpeg","reference-edit.mp4"])body.append(n,new Blob(["bad"],{type:n.endsWith(".mp4")?"video/mp4":"image/jpeg"}),n);
  assert.equal((await glasnaTrial(new Request("https://test/api/glasna-trial",{method:"POST",headers,body}),env,ledger)).status,400);
  assert.equal(calls,0);
 }finally{globalThis.fetch=old;}
});
