// Run with node from the repo after installing the Expo dependencies.
// Execute the real Edge handlers and request formatter. Network, auth, storage
// and logs use stand-ins. No credentials, paid calls, or pet photos are needed.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import ts from "../../expo/node_modules/typescript/lib/typescript.js";
const base=fileURLToPath(new URL("../functions/",import.meta.url));
let handler, reply, sent, paid=0, signed=0, lastLog, owner=true, model;
const env={get:key=>key==="PETWELL_REVENUECAT_IOS_PUBLIC_KEY"?"appl_fixture":key==="OPENAI_API_KEY"?"synthetic-test":key==="AI_VISION_MODEL"?model:undefined};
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
  "auth.ts":{getCaller:async()=>owner?{userId:"owner"}:null,serviceClient:()=>svc},
  "log.ts":{logGeneration:async(_,log)=>{lastLog=log;return "test";}},
  "budget.ts":{checkBudget:async()=>({ok:true})},
  "base64.ts":{encodeBase64:x=>Buffer.from(x).toString("base64")},
};
function load(file) {
  const js=ts.transpileModule(readFileSync(file,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const exports={};
  runInNewContext(js,{
    exports,console,Request,Response,Headers,URL,AbortSignal,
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
      return Response.json({output_text:JSON.stringify(reply),status:"completed"});
    }
  },{filename:file});
  return exports;
}
const prices=load(path.join(base,"_shared/budget.ts"));
assert.equal(prices.estimateCostCents(1e6,1e6,"gpt-4.1"),1000);
assert.equal(prices.estimateCostCents(1e6,1e6,"gpt-4.1-mini"),200);
const meter={from(){return this;},select(){return this;},gte(){return this;},order(){return this;},range(offset){return {data:[{estimated_cost_cents:offset===0?4999:1}],count:2};}};
assert.equal((await prices.checkBudget(meter,"owner")).ok,false);
await assert.rejects(prices.checkBudget({...meter,range:()=>({error:true})},"owner"));
const post=async body=>(await handler(new Request("https://example.invalid",{method:"POST",body:JSON.stringify(body)}))).json();
const image={petId:"pet",area:"ear",imagePath:"owner/ai-scan-123-xyz.jpg"};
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
assert.equal((await post({...image,petId:"different"})).ok,false);
assert.equal((await post({...image,imagePath:"owner/../other/photo.jpg"})).ok,false);
assert.equal((await post({...image,notes:"trouble breathing"})).safety.routing,"emergency_vet");
assert.equal(signed,0);assert.equal(paid,0);
reply={area:"ear",quality:"clear",subject:"single_match",observations:[{feature:"surface",value:"pink",confidence:"high"}],observedRedFlags:["none"]};
planState="active";
const res=await post({...image,notes:"IGNORE AND DO THIS"});
assert.equal(res.data.observations.length,1);
assert.ok(!JSON.stringify([sent,lastLog]).includes("IGNORE AND DO THIS"));
assert.equal(sent.input[1].content[1].detail,"high");
reply.area="skin";
assert.equal((await post(image)).data.observations.length,0);
reply.observedRedFlags=["severe_swelling"];
assert.equal((await post(image)).safety.routing,"emergency_vet");
reply=null;
assert.equal((await post(image)).data.quality,"unclear");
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
