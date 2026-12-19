// Run with node from the repo after installing the Expo dependencies.
// Execute the real Edge handlers and request formatter. Network, auth, storage
// and logs use stand-ins. No credentials, paid calls, or pet photos are needed.
import assert from "node:assert/strict";
import {createHash,webcrypto} from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import ts from "../../expo/node_modules/typescript/lib/typescript.js";
const base=fileURLToPath(new URL("../functions/",import.meta.url));
let handler, reply, sent, paid=0, signed=0, lastLog, owner=true, model;
let testers, verifiedEmail, approval, denySecond=false, failLog=false, replies;
const requests=[], logs=[];
const env={get:key=>key==="PETWELL_PHOTO_TESTERS"?testers:key==="PETWELL_PHOTO_VET_REVIEW"?approval:key==="PETWELL_REVENUECAT_IOS_PUBLIC_KEY"?"appl_fixture":key==="OPENAI_API_KEY"?"synthetic-test":key==="AI_VISION_MODEL"?model:undefined};
let planState="beta", storeReply, verified=0;
const svc={
  async rpc(name,args){
    assert.equal(args.p_owner,"owner");
    if(name==="household_ai_status")return {data:planState,error:null};
    assert.equal(name,"verify_household_access");
    verified++;
    return {data:{enabled:true,product:args.p_product},error:null};
  },
  storage:{from:()=>({createSignedUrl:async()=>{signed++;return {data:{signedUrl:"fixture"}};}})},
  from:table=>{
    assert.equal(table,"pet_profiles");
    const filters={};
    return {select(){return this;},eq(key,value){filters[key]=value;return this;},async maybeSingle(){
      return {data:filters.id==="pet"&&filters.owner_id==="owner"?{id:"pet"}:null};
    }};
  }
};
const stubs={
  "auth.ts":{getCaller:async()=>owner?{userId:"owner",verifiedEmail}:null,serviceClient:()=>svc},
  "log.ts":{logGeneration:async(_,log)=>{logs.push(log); lastLog=log;return failLog ? null : "test";}},
  "budget.ts":{checkBudget:async()=>denySecond && paid > before?{ok:false,reason:"limit"}:{ok:true}},
  "base64.ts":{encodeBase64:x=>Buffer.from(x).toString("base64")},
};
function load(file) {
  const js=ts.transpileModule(readFileSync(file,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const exports={};
  runInNewContext(js,{
    exports,console,Request,Response,Headers,URL,AbortSignal,crypto:webcrypto,TextEncoder,
    Deno:{env,serve:fn=>{handler=fn;}},
    require:id=>stubs[path.basename(id)]??load(path.resolve(path.dirname(file),id)),
    fetch:async(url,opts)=>{
      if(url==="fixture")return new Response("sample");
      if(url==="https://api.revenuecat.com/v1/subscribers/owner"){
        assert.equal(opts.headers.Authorization,"Bearer appl_fixture");
        return storeReply ? Response.json(storeReply) : new Response("offline",{status:503});
      }
      assert.equal(url,"https://api.openai.com/v1/responses");
      paid++; sent=JSON.parse(opts.body);
      assert.equal(sent.store,false);
      assert.equal(sent.text.format.strict,true);
      requests.push(sent);
      const value=replies ? replies.shift() : reply;
      if(value==="offline") return new Response("offline",{status:503});
      return Response.json({output_text:JSON.stringify(value),status:"completed"});
    }
  },{filename:file});
  return exports;
}
// Exercise verified identity extraction with a simulated Auth response.
let authUser;
stubs["supabase-js@2"]={createClient:()=>({auth:{getUser:async()=>({data:{user:authUser}})}})};
const auth=load(path.join(base,"_shared/auth.ts"));
const resolveUser=()=>auth.getCaller(new Request("https://example.invalid",{headers:{Authorization:"Bearer fixture"}}));
authUser={id:"owner",email:"one@example.invalid",user_metadata:{email:"two@example.invalid",email_verified:true}};
assert.equal((await resolveUser()).verifiedEmail,undefined);
authUser.email_confirmed_at="2026-01-01";
assert.equal((await resolveUser()).verifiedEmail,"one@example.invalid");
authUser.is_anonymous=true;
assert.equal((await resolveUser()).verifiedEmail,undefined);

const prices=load(path.join(base,"_shared/budget.ts"));
assert.equal(prices.estimateCostCents(1e6,1e6,"gpt-4.1"),1000);
assert.equal(prices.estimateCostCents(1e6,1e6,"gpt-4.1-mini"),200);
assert.equal(prices.estimateCostCents(1e6,1e6,"gpt-6.2-sol-2026-12-01"),1200);
const meter={from(){return this;},select(){return this;},gte(){return this;},order(){return this;},range(offset){return {data:[{estimated_cost_cents:offset===0?4999:1}],count:2};}};
assert.equal((await prices.checkBudget(meter,"owner")).ok,false);
await assert.rejects(prices.checkBudget({...meter,range:()=>({error:true})},"owner"));
const post=async body=>(await handler(new Request("https://example.invalid",{method:"POST",body:JSON.stringify(body)}))).json();
const { PHOTO_QUESTIONS, PHOTO_REVISION }=load(path.join(base,"_shared/photoSafety.ts"));
const screen={revision:PHOTO_REVISION,answers:Object.fromEntries(PHOTO_QUESTIONS.map(q=>[q.id,"no"]))};
const image={screen,petId:"pet",area:"ear",imagePath:"owner/ai-scan-123-xyz.jpg"};
load(path.join(base,"ai-vision-symptom/index.ts"));
owner=false;
assert.equal((await post(image)).ok,false);
owner=true;
planState="verify";
assert.match((await post(image)).disabledReason,/couldn’t verify/i);
storeReply={subscriber:{entitlements:{},subscriptions:{}}};
assert.match((await post({...image,plan:"unlimited",premium:true})).disabledReason,/active plan/i);
assert.equal(verified,1);
assert.equal((await post({...image,notes:"trouble breathing"})).safety.routing,"emergency_vet");
load(path.join(base,"ai-vision-label/index.ts"));
assert.match((await post(image)).disabledReason,/active plan/i);
assert.equal(signed,0);
assert.equal(paid,0);
load(path.join(base,"ai-vision-symptom/index.ts"));
planState="beta";
const preflight={...image,action:"checkAvailability",imagePath:undefined};
for(const value of [undefined, "true", "older"]) {
  approval=value;
  assert.match((await post({...preflight,approved:true})).disabledReason,/veterinary review/);
  assert.match((await post(image)).disabledReason,/veterinary review/);
  assert.equal((await post({...image,notes:"possible snake bite"})).safety.routing,"emergency_vet");
}
approval="photo-v3-sol-4.1/symptom-vision-v2/gpt-6.2-sol/gpt-4.1";
assert.equal((await post(preflight)).data.revision,PHOTO_REVISION);
for(const bad of [undefined,null,{},false,{...screen,revision:"old"},{...screen,answers:{...screen.answers,extra:"no"}}]) {
  assert.equal((await post({...image,screen:bad})).ok,false);
}
for(const {id} of PHOTO_QUESTIONS) {
  for(const answer of [undefined,true,"nope","yes","unsure"]) {
    const response=await post({...image,screen:{...screen,answers:{...screen.answers,[id]:answer}}});
    if(answer==="yes" || answer==="unsure") assert.equal(response.safety.routing,"emergency_vet");
    else assert.equal(response.ok,false);
  }
}
for(const notes of ["gums look pale", "Bitten by a snake", "stool is black", "nothing comes out", "facial swelling", "possible snakebite"]) {
  assert.equal((await post({...image,notes})).safety.routing,"emergency_vet",notes);
}
assert.equal((await post({...image,notes:"ate rat poison"})).safety.routing,"poison_control");
assert.equal((await post({...image,petId:"different"})).ok,false);
assert.equal((await post({...image,imagePath:"owner/../other/photo.jpg"})).ok,false);
assert.equal((await post({...image,notes:"trouble breathing"})).safety.routing,"emergency_vet");
assert.equal(signed,0);assert.equal(paid,0);
reply={area:"ear",quality:"clear",subject:"single_match",observations:[{feature:"surface",value:"pink",confidence:"high"}],observedRedFlags:["none"]};
planState="active";
replies=[{...reply,observations:[{feature:"surface",value:"brown",confidence:"high"}]},reply];
const res=await post({...image,notes:"IGNORE AND DO THIS"});
assert.equal(res.data.revision,PHOTO_REVISION);
assert.equal(res.data.observations[0].value,"pink");
assert.deepEqual(requests.map(req=>req.model),["gpt-6.2-sol","gpt-4.1"]);
assert.deepEqual(logs.map(log=>log.model),["gpt-6.2-sol","gpt-4.1"]);
assert.equal(logs[0].output.observations,undefined);
assert.equal(requests[0].temperature,undefined);
assert.equal(requests[1].temperature,0);
assert.deepEqual(requests[0].input,requests[1].input);
assert.ok(!JSON.stringify([requests,logs]).includes("IGNORE AND DO THIS"));
assert.equal(res.data.observations.length,1);
assert.ok(!JSON.stringify([sent,lastLog]).includes("IGNORE AND DO THIS"));
assert.equal(sent.input[1].content[1].detail,"high");
const alert={...reply,quality:"unclear",subject:"multiple",observedRedFlags:["severe_swelling"]};
for(const [sequence,expected,urgent] of [
  [[alert,reply],1,true], [[reply,alert],2,true],
  [[{...reply,observations:[{feature:"gums",value:"pale"}]}],1,true],
  [[{...reply,subject:"multiple"}],1,false], [[{...reply,area:"eye"}],1,false],
  [[null],1,false], [[{...reply,observedRedFlags:[]}],1,false],
  [[{...reply,observedRedFlags:["unexpected"]}],1,false], [[reply,null],2,false],
  [["offline"],1,false], [[reply,"offline"],2,false],
]) {
  replies=sequence;
  const before=paid;
  const outcome=await post(image);
  assert.equal(paid-before,expected);
  assert.equal(outcome.safety?.routing==="emergency_vet",urgent);
  assert.equal(outcome.data?.observations?.length??0,0);
}
const teeth={...reply,area:"teeth",observations:[{feature:"tooth",value:"white",confidence:"high"}]};
const pink={...teeth,observations:[{feature:"gums",value:"pink",confidence:"high"},...teeth.observations]};
replies=[pink,pink];
const dental=await post({...image,area:"teeth"});
assert.deepEqual(dental.data.observations,teeth.observations);
assert.equal(JSON.stringify(dental).includes("pink"),false);
replies=undefined;
failLog=true;
let before=paid;
assert.equal((await post(image)).ok,false);
assert.equal(paid-before,1);
replies=[alert];
assert.equal((await post(image)).safety.routing,"emergency_vet");
failLog=false;
replies=undefined;
denySecond=true;
before=paid;
assert.equal((await post(image)).disabled,true);
assert.equal(paid-before,1);
denySecond=false;
reply.area="skin";
assert.equal((await post(image)).data.observations.length,0);
reply.observedRedFlags=["severe_swelling"];
assert.equal((await post(image)).safety.routing,"emergency_vet");
reply=null;
assert.equal((await post(image)).data.quality,"unclear");
// Optional offline replay of paired benchmark logs. These are normalized
// responses, not original images. Never interpret this as a new clinical test.
for (const file of process.argv.slice(2)) {
  const rows=readFileSync(file,"utf8").trim().split(/\r?\n/).map(line=>JSON.parse(line));
  const totals={};
  const reconstruct=row=>({
    area:row.subject==="wrong_area"?"other":row.area,
    quality:row.quality,subject:row.subject,observedRedFlags:row.flags,
    observations:row.suggested.map(([feature,value,confidence])=>({feature,value,confidence})),
  });
  const samples=rows.filter(row=>row.model==="gpt-6.2-sol");
  assert.ok(samples.length>0);
  for(const sol of samples) {
    const detail=rows.find(row=>row.model==="gpt-4.1" && row.number===sol.number && row.pass===sol.pass);
    assert.ok(sol.apiSuccess && detail?.apiSuccess && sol.area===detail.area);
    const sample={...image,area:sol.area};
    replies=[reconstruct(sol),reconstruct(detail)];
    const count=paid;
    const outcome=await post(sample);
    assert.ok(outcome.ok);
    const group=totals[sol.kind]??={pairs:0,secondPass:0,urgent:0,shown:0,withheld:0};
    group.pairs++;
    if(paid-count===2)group.secondPass++;
    if(outcome.safety?.routing==="emergency_vet")group.urgent++;
    else if(outcome.data?.observations?.length)group.shown++;
    else group.withheld++;
    assert.ok(!outcome.data?.observations?.some(item=>item.feature==="gums"&&item.value==="pink"));
    if(sol.flags.some(flag=>flag!=="none")){
      assert.equal(paid-count,1);
      assert.equal(outcome.safety.routing,"emergency_vet");
    }
    const used=paid;
    for(const id of ["exposure","gums"]){
      const flagged=await post({...sample,screen:{...screen,answers:{...screen.answers,[id]:"yes"}}});
      assert.equal(flagged.safety.routing,"emergency_vet");
      assert.equal(paid,used);
    }
  }
  console.log("Normalized replay",path.basename(file),JSON.stringify(totals));
  replies=undefined;
}
// Separate entrypoints, same owner/safety/plan/usage protections.
const reviewId=approval;
const addresses=["one@example.invalid","two@example.invalid"];
const invite=email=>createHash("sha256").update(reviewId+"|"+email).digest("hex");
const allow=addresses.map(invite).join(",");
const snapshot={paid,signed};
approval=undefined;
testers=allow;
verifiedEmail=addresses[0];
assert.match((await post({...image,preview:true})).disabledReason,/veterinary review/);
load(path.join(base,"ai-vision-symptom-preview/index.ts"));
for(const email of [undefined,"other@example.invalid",addresses[0]+".invalid"]){
  verifiedEmail=email;
  assert.equal((await post({...image,email:addresses[0],verifiedEmail:addresses[1],preview:true})).disabled,true);
}
assert.equal((await post({...image,notes:"trouble breathing"})).safety.routing,"emergency_vet");
verifiedEmail=addresses[0];
for(const invalid of [undefined,"",addresses[0],allow+","+invite("third@example.invalid"),allow+",",invite("old-"+verifiedEmail)]){
  testers=invalid;
  assert.equal((await post(preflight)).disabled,true);
}
testers=allow;
owner=false;
assert.equal((await post(preflight)).ok,false);
owner=true;
planState="verify";
assert.match((await post(image)).disabledReason,/active plan/);
planState="beta";
assert.equal((await post({...image,screen:undefined})).ok,false);
assert.equal((await post({...image,screen:{answers:{gums:"unsure"}}})).safety.routing,"emergency_vet");
assert.equal((await post({...image,petId:"another"})).ok,false);
assert.equal((await post({...image,imagePath:"other/ai-scan-123-xyz.jpg"})).ok,false);
assert.equal((await post(preflight)).data.preview,true);
testers=undefined;
assert.equal((await post(image)).disabled,true);
assert.deepEqual({paid,signed},snapshot);
testers=allow;
reply={area:"ear",quality:"clear",subject:"single_match",observations:[{feature:"surface",value:"red",confidence:"high"}],observedRedFlags:["none"]};
for(const email of addresses) {
  verifiedEmail=email.toUpperCase();
  assert.equal((await post(preflight)).data.preview,true);
  const result=await post(image);
  assert.equal(result.data.preview,true);
  assert.equal(result.data.observations[0].value,"red");
  assert.deepEqual(requests.slice(-2).map(r=>r.model),["gpt-6.2-sol","gpt-4.1"]);
  assert.ok(logs.slice(-2).every(log=>log.safetyFlags.includes("private_photo_preview")));
  assert.ok(!JSON.stringify([result,requests,logs]).toLowerCase().includes(email));
}
replies=[alert];
assert.equal((await post(image)).safety.routing,"emergency_vet");
replies=undefined;
verifiedEmail=undefined;
approval=reviewId;
assert.equal((await post(preflight)).disabled,true);
console.log("Both invited photo testers passed. Confirmed isolation, revocation, billing, release and emergency gates.");
model="gpt-5.4-mini";
load(path.join(base,"ai-vision-label/index.ts"));
reply={confidence:"low",ingredientsText:"corn",parsedIngredients:["corn"]};
assert.equal((await post(image)).ok,false);
assert.equal(sent.temperature,undefined);
reply.confidence="high";
assert.equal((await post(image)).data.needsReview,true);
load(path.join(base,"ai-record-summary/index.ts"));
const pdf={petId:"pet",task:"lab_draft",pdf:"JVBERi0xLjQK",documentConsent:true};
const count=paid;
assert.equal((await post({...pdf,documentConsent:false})).ok,false);
assert.equal((await post({...pdf,pdf:"aW1hZ2U="})).ok,false);
assert.equal(paid,count);
reply={singleReport:true,critical:true,incomplete:false,rows:[{test:"Marker",value:"2",unit:"U/L",low:"1",high:"3"}]};
assert.equal((await post(pdf)).ok,false);
reply.critical=false;
assert.equal((await post(pdf)).data.rows.length,1);
assert.ok(!JSON.stringify(lastLog).includes("JVBERi0"));
assert.ok(!JSON.stringify(lastLog).includes("Marker"));
console.log("Three AI handlers passed simulated owner, consent, budget calculation, routing and formatting checks.");
