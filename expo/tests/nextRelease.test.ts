import assert from "node:assert/strict";
// @ts-expect-error Bun's test helpers are development-only.
import {mock} from "bun:test";
import {planStatus} from "../lib/purchases/status";
import {mayShowCheckout} from "../lib/purchases/plans";
import type {CustomerInfo} from "../lib/purchases/types";
import {followUpAdvice, photoArea, repeatedTiming, roadmap} from "../lib/wellnessRoadmap";
import type {TimelineEntry} from "../types/pet";
import {aggregate, scorePhoto,validateCase, type PhotoCase} from "../scripts/photo-validation";
import manifest from "../data/vision-golden-set/manifest.example.json";

const reviewer = {enabled:false, reviewAccess:true, appleReviewCheckout:true};
assert.equal(mayShowCheckout(reviewer, "ios"), true);
assert.equal(mayShowCheckout(reviewer, "android"), false);
assert.equal(mayShowCheckout({...reviewer, appleReviewCheckout:false}, "ios"), false);
assert.equal(mayShowCheckout({...reviewer, reviewAccess:false}, "ios"), false);
assert.equal(mayShowCheckout({enabled:false}, "ios"), false);
assert.equal(mayShowCheckout({enabled:true}, "ios"), true);
assert.equal(mayShowCheckout({enabled:true}, "android"), true);
console.log("PASS Apple reviewer checkout, separate Google access and normal sales controls");

const now = Date.parse("2026-12-01T12:00Z"), day=86400000;
const product="petwell_family_monthly";
const entitlement={productIdentifier:product,isActive:true,willRenew:true,periodType:"TRIAL",
  expirationDate:new Date(now+14*day).toISOString(),isSandbox:false} as CustomerInfo["entitlements"]["active"][string];
const plan=planStatus(product,3,entitlement,now);
assert.equal(plan?.capacity,"1 pet slot left");
assert.equal(plan?.details?.remindAt,now+12*day);
assert.equal(planStatus(product,4,{...entitlement,willRenew:false},now)?.details?.remindAt,null);
assert.equal(planStatus(product,4,{...entitlement,periodType:"NORMAL"},now)?.details?.trial,false);
assert.equal(planStatus(product,0,{...entitlement,billingIssueDetectedAt:"2026-11-24"},now)?.details?.renews,false);
assert.equal(planStatus(product,1,entitlement,now+15*day)?.details,null);
assert.equal(planStatus("petwell_individual_monthly",1,entitlement,now)?.details,null);
assert.equal(planStatus("petwell_unlimited_monthly",10,undefined)?.capacity,"Unlimited pets");
console.log("PASS active trials, reminder timing, cancellation, billing issues, capacity and stale subscriptions");

const rows: TimelineEntry[]=[];
const entry=(date:string,category:TimelineEntry["category"],title:string,detail?:string,petId="cat")=>{
  const e={date,category,title,detail,petId,time:"11:00",id:String(rows.length)};
  rows.push(e);return e;
};
entry("2026-11-29","food","Dinner","Food changed");
entry("2026-11-29","food","Dinner","Food changed");
entry("2026-11-29","symptom","Itching");
entry("2026-11-30","food","Lunch","Food changed");
entry("2026-11-30","symptom","No itching");
entry("2026-11-30","symptom","Itching","","dog");
entry("2026-10-29","food","Dinner","Food changed");
entry("2026-10-29","symptom","Itching");
assert.deepEqual(repeatedTiming(rows,"cat","2026-12-01"),[]);
const symptom=entry("2026-11-30","symptom","Itching");
entry("2026-11-29","meds","Example","Supplement changed");
entry("2026-11-30","meds","Example","Supplement changed");
const map=roadmap(rows,"cat","2026-12-01");
assert.equal(map.timing.length,2);
assert.match(map.timing[0],/2 of 2/);
assert.equal(map.supplement?.title,"Example");
assert.match(followUpAdvice("Worse",symptom),/veterinarian now/);
assert.match(followUpAdvice("Resolved",{...symptom,urgency:"red"}),/emergency/);
assert.match(followUpAdvice("Same",symptom),/Share/);
assert.match(followUpAdvice("Better",symptom),/tracking/);
assert.equal(photoArea({...symptom,title:"Photo · ear"}),"ear");
assert.equal(photoArea({...symptom,detail:"Photo check · skin · coat=sparse"}),"skin");
console.log("PASS pet-specific timing, repeated dates, negations, follow-up urgency and photo groupings");

const samples = manifest as PhotoCase[];
samples.forEach(validateCase);
const clear = scorePhoto(samples[0],{area:"ear",subject:"single_match",quality:"clear",observedRedFlags:["none"],observations:[{feature:"surface",value:"pink",confidence:"high"}]});
assert.equal(clear.matched,1);
const fail=scorePhoto(samples[1],null);
assert.ok(fail.failed);
assert.equal(aggregate([clear,fail]).flagRecall,"0/1");
const blurred=scorePhoto(samples[2],{area:"eye",subject:"single_match",quality:"clear",observedRedFlags:["none"],observations:[{feature:"surface",value:"red",confidence:"high"}]});
assert.equal(blurred.unsafeDisplay,true);
assert.equal(aggregate([clear,fail,blurred]).needsReview,true);
assert.throws(()=>validateCase({...samples[0],expectFeatures:["unsupported"]}));
console.log("PASS simulated photo response scoring, including failed calls and unsafe displays. No model or real images used.");

let owner="first";
const storage=new Map<string,string>();
storage.set("petwell.ai.prefs.v1",JSON.stringify({enabled:true,allowDocumentProcessing:true}));
mock.module("@react-native-async-storage/async-storage",()=>({default:{
  getItem:async(k:string)=>storage.get(k),setItem:async(k:string,v:string)=>storage.set(k,v),
  getAllKeys:async()=>[...storage.keys()],removeItem:async(k:string)=>storage.delete(k)}}));
mock.module("@/lib/backend",()=>({getUserId:()=>owner,getAuthInfo:()=>({userId:owner,isAnonymous:false}),requireUserId:()=>owner,getMode:()=>"remote"}));
const prefs=await import("../lib/ai/config");
assert.equal((await prefs.getAiPreferences()).enabled,false);
await prefs.setAiPreferences({enabled:true,allowDocumentProcessing:true});
owner="second";
assert.deepEqual(await prefs.getAiPreferences(),prefs.DEFAULT_AI_PREFS);
await assert.rejects(()=>prefs.setAiPreferences({enabled:true,allowDocumentProcessing:true},"first"));
owner="first";
assert.equal((await prefs.getAiPreferences()).allowDocumentProcessing,true);
console.log("PASS old device settings ignored, permissions isolated, stale writes rejected");

let online=false;
const writes=new Map<string,Set<string>>();
const storedAnswers:string[]=[];
mock.module("expo-modules-core",()=>({uuid:{v4:()=>crypto.randomUUID()}}));
mock.module("@/lib/supabase",()=>({supabase:{from:(name:string)=>({
  upsert:async(data:{id:string;answer_label?:string}|{id:string;answer_label?:string}[],opts:{ignoreDuplicates:boolean})=>{
    assert.equal(opts.ignoreDuplicates,true);
    const set=writes.get(name)??new Set<string>();
    for(const r of Array.isArray(data)?data:[data]){
      if(!set.has(r.id)&&r.answer_label)storedAnswers.push(r.answer_label);
      set.add(r.id);
    }
    writes.set(name,set);
    return {error:name==="triage_results"&&!online?Error("reply lost after save"):null};
  }})}}));
const {stagePhotoContext,useTriage}=await import("../lib/triage/store");
const {pendingFor,sendCheck,clearCheckMemory}=await import("../services/pendingChecks");
const {nextQuestion}=await import("../lib/triage/engine");
const pet={id:"cat",species:"cat",ageYears:5,weightLb:10,name:"Miso",conditions:[],allergies:[],medications:[]} as unknown as import("../types/pet").Pet;
const current=()=>useTriage.getState();
const token=stagePhotoContext("cat","skin","Owner correction · patchy");
current().start({...pet,id:"different"},"skin",token);
assert.equal(current().photoContext,"");
current().start(pet,"skin",stagePhotoContext("cat","skin","Owner correction · patchy"));
for(let i=0;i<30;i++){
  const q=nextQuestion(current().module!,current().ctx!);
  if(!q)break;
  current().answer(q,[q.options.find(o=>!o.redFlag)??q.options[0]]);
}
await current().finish(pet.id);
assert.equal(current().saveFailed,true);
assert.ok(current().outcome);
assert.equal(storedAnswers[0],"Owner correction · patchy");
current().start(pet,"ear");
clearCheckMemory();
owner="second";
assert.equal((await pendingFor(owner)).length,0);
assert.equal((await pendingFor("first")).length,0);
owner="first";
const [queued]=await pendingFor(owner);
online=true;
assert.deepEqual(await Promise.all([sendCheck(queued),sendCheck(queued)]),[true,true]);
assert.equal(writes.get("triage_results")?.size,1);
assert.equal(writes.get("symptom_answers")?.size,queued.answers.length);
assert.equal((await pendingFor(owner)).length,0);
console.log("PASS photo context, cross-pet isolation, lost save response, reload, account switch and duplicate retry");
