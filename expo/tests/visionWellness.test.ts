import {HOUSEHOLD_PLANS, householdOfferReady, productFor} from "../lib/purchases/plans";
import {fileURLToPath} from "node:url";
import {guideReferences} from "../lib/integrative/guideReferences";
import {GUIDES} from "../lib/integrative/pathways";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {photoChannel, PHOTO_QUESTIONS, PHOTO_REVISION, photoDecision, photoWarning} from "../lib/ai/photoSafety";
import {compareNotes, ownScan, photoNote, photoReport,visualFlags} from "../lib/ai/photoReport";
import {combinationQuestions} from "../lib/careJourney";
import {draftRows} from "../lib/labDraft";
import {nutritionLog,parseWearable,planSummary,planTitle,resultTitle,supplyDate} from "../lib/wellness";
import type {TimelineEntry} from "../types/pet";
for(const g of GUIDES) for(const s of ["cat","dog"]) if(g.species===s || g.species==="both") assert.ok(guideReferences(g.id,s)[0]?.url?.startsWith("https://"),g.id);
const read=(p:string)=>readFileSync(fileURLToPath(new URL(p,import.meta.url).href),"utf8").replace(/\r\n/g,"\n");
assert.equal(read("../lib/ai/photoReport.ts"),read("../../supabase/functions/_shared/photoReport.ts"));
const profiles=JSON.parse(read("../eas.json")).build;
assert.equal(profiles["ios-photo-test"].ios.env.EXPO_PUBLIC_PETWELL_PHOTO_TEST,"1");
assert.equal(profiles.production.ios.env.EXPO_PUBLIC_PETWELL_PHOTO_TEST,"0");
for(const platform of ["ios","android","web"]) for(const flag of ["1","0",undefined]){
  const preference=photoChannel(platform,flag);
  const expected=platform==="ios"&&flag==="1";
  assert.equal(preference.preview,expected);
  assert.equal(preference.enabled,expected);
  assert.equal(photoChannel(platform,flag,"0").enabled,expected);
  assert.equal(preference.endpoint, expected ? "ai-vision-symptom-preview" : "ai-vision-symptom");
}
const symptom=read("../../supabase/functions/_shared/symptomPhoto.ts");
assert.ok(symptom.indexOf("if (textAssess.routing)")<symptom.indexOf("createSignedUrl"));
assert.ok(!symptom.slice(symptom.indexOf("const userContent")).includes("notes"));
const ear={area:"ear",quality:"clear",subject:"single_match",observations:[{feature:"surface",value:"red",confidence:"high" as const}],observedRedFlags:["none"]};
assert.equal(photoReport(ear,"ear").observations.length,1);
const screen={revision:PHOTO_REVISION,answers:Object.fromEntries(PHOTO_QUESTIONS.map(q=>[q.id,"no"]))};
assert.equal(photoDecision(screen),"answered");
assert.equal(photoDecision({...screen,revision:"old"}),"incomplete");
for(const {id} of PHOTO_QUESTIONS){
  for(const value of ["yes","unsure"]){
    assert.equal(photoDecision({revision:"old",answers:{[id]:value}}),"urgent");
  }
  assert.equal(photoDecision({...screen,answers:{...screen.answers,[id]:undefined}}),"incomplete");
}
for(const text of ["her gums are very pale","snake bite","swollen face","gums look blue","tongue turned gray","black, tarry stool","severe pain"])assert.ok(photoWarning(text),text);
for(const text of ["pink gums","black coat","white tooth","brown debris"])assert.equal(photoWarning(text),undefined);
const mixed={...ear,observations:[...ear.observations,{feature:"debris",value:"brown",confidence:"medium"}]};
assert.equal(photoReport(mixed,"ear",true,"screen").quality,"clear");
assert.deepEqual(photoReport(mixed,"ear",true,"screen").observations,[]);
assert.equal(photoReport(mixed,"ear").quality,"unclear");
const pinkGums={feature:"gums",value:"pink",confidence:"high" as const};
assert.equal(photoNote("teeth",[pinkGums]),"");
assert.equal(photoNote("teeth",[pinkGums,{feature:"tooth",value:"white",confidence:"high"}]),"Photo check · teeth · tooth=white");
for(const change of [{area:"eye"},{quality:"unclear"},{subject:"other"},{subject:"multiple"},{subject:undefined},
 {observations:[]},{observedRedFlags:[]},{observations:[null]},{observations:[{...ear.observations[0],confidence:"medium"}]},
 {observations:[{...ear.observations[0],value:"take this medication"}]},{observations:[...ear.observations,...ear.observations]}]){
  assert.equal(photoReport({...ear,...change},"ear").observations.length,0);
}
assert.equal(photoReport(ear,"ear",false).observations.length,0);
for(const flag of visualFlags) assert.ok(photoReport({...ear,quality:"unclear",observedRedFlags:[flag]},"teeth",false).observedRedFlags.includes(flag));
assert.ok(photoReport({...ear,observations:[{feature:"gums",value:"bluish"}]},"teeth").observedRedFlags.includes("pale_or_bluish_gums"));
assert.ok(ownScan("owner/ai-scan-123-xyz.jpg","owner"));
for(const p of ["other/ai-scan-123-xyz.jpg","owner/../other/photo.jpg","owner/%2e%2e/private.jpg","owner//file","owner/not-ai.jpg"])assert.ok(!ownScan(p,"owner"));
const a={petId:"a",imagePath:"a/one",date:"2026-12-01",detail:photoNote("ear",ear.observations)};
const b={...a,imagePath:"a/two",date:"2026-12-02",detail:photoNote("ear",[{...ear.observations[0],value:"pink"}])};
assert.equal(compareNotes(a,b).length,1);
for(const change of [{petId:"other"},{date:a.date},{imagePath:a.imagePath},{detail:photoNote("skin",ear.observations)},{detail:"raw comment"}])assert.deepEqual(compareNotes(a,{...b,...change}),[]);
const lab={test:"Marker",value:"8",low:"2",high:"7",unit:"U/L"};
assert.equal(draftRows([lab]),"Marker | 8 | U/L | 2 | 7");
for(const raw of [[],[lab,lab],[null],[{...lab,low:null}],[{...lab,value:"<8"}],[{...lab,test:"X\nY"}],[{...lab,unit:"IU/L|1"}]])assert.equal(draftRows(raw),null);
for(const [medicine,product] of [["warfarin","melatonin"],["metronidazole","milk thistle"],["amoxicillin","probiotic"],["calcium","lysine"],["fluoxetine","St. John's wort"]]){
 assert.ok(combinationQuestions([medicine],product).length);
 assert.ok(combinationQuestions([product],medicine).length);
}
assert.equal(supplyDate(a.date,"20","2","3")?.date,"2026-12-08");
assert.equal(supplyDate(a.date,"0.5","0.25","3")?.date,a.date);
assert.equal(supplyDate(a.date,"20","0","3"),undefined);
assert.equal(nutritionLog("10","100","20","150"),undefined);
assert.ok(nutritionLog("5","100","20","150")?.includes("-30 kcal"));
const csv="date,active_minutes,sleep_minutes\n2026-12-01,30,700";
assert.equal(parseWearable(csv,a.date)?.length,1);
for(const bad of [csv.replace("700","1440"),csv+"\n2026-12-01,0,0",csv.replace("30","-1"),csv.replace("01","09")])assert.equal(parseWearable(bad,a.date),null);
const goal:TimelineEntry={id:"start",date:a.date,time:"12:00",title:planTitle,detail:"Meals finished · 2",category:"vet",petId:"a"};
const day={...goal,id:"daily",refId:goal.id,title:resultTitle};
const logs=[goal,day,day,{...day,petId:"b",date:b.date},{...day,date:b.date,refId:"other"}];
assert.equal(planSummary(logs,"a",b.date)?.count,1);
assert.equal(planSummary(logs,"a",b.date)?.todayLogged,false);
assert.equal(planSummary(logs,"a","2026-12-31")?.day,31);
console.log("Vision, comparison, lab drafts, interaction prompts, tracking, stock and wearable checks passed.");

const offer=HOUSEHOLD_PLANS.map(p=>({identifier:productFor(p.id,"monthly"),price:p.monthly/100,priceString:"local",currencyCode:"USD",subscriptionPeriod:"P1M",introPrice:{price:0,cycles:1,period:"P2W"}}));
assert.ok(householdOfferReady(offer));
assert.ok(householdOfferReady(offer.map(p=>({...p,introPrice:{...p.introPrice,period:"P14D"}}))));
assert.ok(!householdOfferReady(offer.slice(1)));
for(const patch of [{price:12},{identifier:"legacy"},{subscriptionPeriod:"P1Y"},{introPrice:null},{introPrice:{price:0,cycles:1,period:"P7D"}},{introPrice:{price:1,cycles:1,period:"P2W"}}]){
 assert.ok(!householdOfferReady([{...offer[0],...patch},...offer.slice(1)]));
}
