import { assessInput } from "../lib/ai/safety";
import assert from "node:assert/strict";
import { combinationQuestions, labTitle, panelDetail, previousLab, readPanel, realDate, careSummary } from "../lib/careJourney";
import { feedbackTemplate, reviewFeedback } from "../lib/report/visitFeedback";
import { shoppingLink } from "../lib/integrative/shopping";
import { GRADED_PRODUCTS } from "../lib/protocols/productCatalog";
import { GENERIC_MODULE, MODULES } from "../lib/triage/modules";
import { applyAnswer, buildOutcome, emptyContext, nextQuestion } from "../lib/triage/engine";
import { warningSigns } from "../lib/safetySignals";
import type { Pet, TimelineEntry } from "../types/pet";

const today="2026-12-15";
const entry:TimelineEntry={id:"1",petId:"demo",date:"2026-12-12",time:"",title:labTitle,category:"vet"};
const example="Marker|2.5|mg/dL|1|2\nSecond\t4\tU/L\t4\t6";
const panel=readPanel(example)!;
assert.deepEqual(panel.map(r=>r.flag),["Above range","In range"]);
assert.equal(readPanel("Test|0.3|mg/dL|1|2")?.[0].flag,"Below range");
for(const invalid of ["","Marker||mg|1|2","Label|<2|U|1|3","Test|1|U|3|1","Test|Inf|mg|0|2",example+"\nBad",example+"\n"+example]) assert.equal(readPanel(invalid),null);
assert.ok(!realDate("2026-02-29",today) && !realDate("2027-01-01",today) && realDate("2024-02-29",today));
const logs=[{...entry,detail:panelDetail("Clinic A",panel)}];
assert.equal(previousLab(logs,today,"Clinic A",panel[0])?.value,2.5);
assert.equal(previousLab(logs,today,"Clinic B",panel[0]),undefined);
assert.equal(previousLab(logs,today,"Clinic A",{...panel[0],unit:"g/L"}),undefined);
assert.equal(previousLab(logs,today,"Clinic A",{...panel[0],high:6}),undefined);
for(const [medicine,product] of [["warfarin","fish oil"],["meloxicam","Potent Sea"],["metacam","salmon oil"],["levothyroxine","calcium carbonate"],["insulin","Cosequin"],["sertraline","glucosamine"]]) {
  assert.ok(combinationQuestions([medicine],product).length);
}
assert.equal(combinationQuestions(["unknown"],"fish oil").length,0);
assert.equal(combinationQuestions(["warfarin"],"unspecified").length,0);
for (const text of ["dry heaving","Hit by a truck","can’t keep water down","Unable to stand","Sudden vision loss","Continuous bleeding"]) {
  assert.equal(assessInput(text).routing,"emergency_vet");
}
assert.equal(assessInput("repeated ear scratching").emergency,false);
for(const sign of ["Heat stroke","pale gums","staggering","Hit by a car","cannot stand","vomiting blood","dry heaving","Her belly is swollen","Can't keep water down"]) assert.ok(warningSigns(sign).length,sign);
for(const denial of ["No dry heaving","No swollen belly","No vomiting blood"]) assert.equal(warningSigns(denial).length,0);
const page="https://adoredbeast.com/products/healthy-gut";
for(const action of ["avoid","caution","vet_only","info_only",null] as const) assert.equal(shoppingLink(page,action),null);
for(const bad of ["javascript:alert(1)",page+"?tag=unreviewed",page+"/../affiliate",page+"#coupon","https://drjudymorgan.com/pages/affiliate","https://adoredbeast.com@example.com/products/foo","https://adoredbeast.com/products/affiliate-portal","https://example.test/products/test"]) assert.equal(shoppingLink(bad,"recommend"),null,bad);
assert.deepEqual(shoppingLink(page,"recommend"),{url:page,affiliate:false});
const offers=GRADED_PRODUCTS.filter(p=>p.action==="recommend");
assert.equal(offers.length,23);
for(const p of offers) assert.deepEqual(shoppingLink(p.url,p.action),{url:p.url,affiliate:false},p.name);
let checks=0;
for(const species of ["dog","cat"] as const){
  const pet:Pet={id:"demo",species,name:"Moon",breed:"Mixed",ageYears:7,conditions:[],allergies:[],photo:"",weightLb:12,sex:"female",status:"stable",statusNote:"",recentChange:"",riskWatch:""};
  const urinary=MODULES.find(m=>m.id==="urinary")!;
  const stream=urinary.questions.find(q=>q.id==="stream")!;
  const normal=applyAnswer(emptyContext({...pet,sex:"male"}),stream,stream.options.filter(o=>o.id==="normal"));
  assert.doesNotMatch(JSON.stringify(buildOutcome(urinary,normal).causes),/urethral blockage/i);
  const feedback=feedbackTemplate(pet)+"Call if worse";
  assert.equal(reviewFeedback(pet,feedback),null);
  assert.ok(reviewFeedback({...pet,name:"Another"},feedback));
  assert.ok(reviewFeedback(pet,feedbackTemplate(pet)));
  assert.ok(reviewFeedback(pet,feedback+"https://example.com/"));
  const s=careSummary(pet,[...logs,{...entry,category:"weight",value:14},{...entry,category:"weight",date:today,value:17},{...entry,petId:"other",category:"weight",date:today,value:1000}],today);
  assert.match(s.weight,/14 lb → .*17 lb/);
  assert.doesNotMatch(s.report,/1000/);
  assert.equal(s.latestVisit,undefined);
  assert.equal(s.days,2);
  for(const m of [...MODULES,GENERIC_MODULE]){
    let base=emptyContext(pet);
    for(const q of m.questions){
      for(const o of q.options){
        const ctx=applyAnswer(base,q,[o]);
        const outcome=buildOutcome(m,ctx);
        assert.equal(outcome.confidence,"Unrated");
        assert.deepEqual(outcome.causes,buildOutcome({...m,causes:m.causes.slice().reverse()},ctx).causes);
        assert.ok(outcome.causes.every(c=>c.basis && !("score" in c)));
        if(species==="dog") assert.doesNotMatch(JSON.stringify(outcome.causes),/feline idiopathic/i);
        if(outcome.urgency==="red" || m.id==="generic") assert.deepEqual(outcome.causes,[]);
        if(o.urgencyFloor==="red") {
          assert.equal(outcome.urgency,"red");
          assert.equal(nextQuestion(m,ctx),null);
        }
        checks++;
      }
      base=applyAnswer(base,q,[]);
    }
  }
}
console.log("Care plan, labs, handoff, interactions, 23 product links and",checks,"isolated symptom answers passed");
