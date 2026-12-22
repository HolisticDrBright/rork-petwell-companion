import {auditTreat} from "../lib/integrative/treats";
import assert from "node:assert/strict";
import type {Pet, TimelineEntry} from "../types/pet";
import {GUIDES,forConcern,guideFor} from "../lib/integrative/pathways";
import {MODULES} from "../lib/triage/modules";
import {applyAnswer,buildOutcome,emptyContext,nextQuestion} from "../lib/triage/engine";
import {TRIAGE_TO_SYSTEM} from "../lib/integrative/catalog";
import {buildPlan} from "../lib/integrative/engine";
import {conditionForPet, PROTOCOL_ORDER} from "../lib/integrative/conditions";
import {programsForSpecies} from "../lib/integrative/programs";
import {productsForCondition} from "../lib/protocols/productPicks";
import {checkInTime, observationDetail,pendingCheckIns} from "../lib/careFollowUp";
import {followUpEntry} from "../lib/checkIn";
import {warningHistory} from "../lib/safetySignals";
import {selectMealPlan} from "../lib/integrative/meals";

assert.equal(new Set(GUIDES.map(g=>g.id)).size,33);
assert.equal(MODULES.length,10);
let routes=0,emergencies=0;
for(const species of ["dog","cat"] as const){
  const pet:Pet={id:"test",species,name:"Pip",ageYears:3,sex:"female",breed:"Test",photo:"",status:"stable",statusNote:"",conditions:[],allergies:[],recentChange:"",riskWatch:"",weightLb:15};
  for(const g of GUIDES){
    assert.equal(!!guideFor(g.id,species),g.species===species||g.species==="both");
    const publicGuide=guideFor(g.id,species);
    if(publicGuide) assert.ok(!("action" in publicGuide) && !("context" in publicGuide));
    assert.ok(g.action && g.context && g.track && g.escalate && g.question.endsWith("?"));
  }
  assert.equal(programsForSpecies(species).some(p=>p.id==="senior_cat_hydration_14"),species==="cat");
  assert.equal(programsForSpecies(species).some(p=>p.id==="pancreatitis_recovery_14"),species==="dog");
  assert.equal(selectMealPlan(pet,{conditionId:"pancreatitis"}).plan.species,species);
  if(species==="cat") assert.doesNotMatch(JSON.stringify(conditionForPet("pancreatitis",species)),/dogs|low.fat/i);
  const histories=[{allergies:["Fish"]},{conditions:["Possible food intolerance"]},{medications:["Unknown prescription"]},{historyUnavailable:true}];
  assert.equal(auditTreat({name:"Biscuit"},{...pet,medications:["Test"]}).dailyBudgetTreats,null);
  assert.equal(auditTreat({name:"Chocolate"},{...pet,medications:["Test"]}).verdict,"avoid");
  for (const conditionId of PROTOCOL_ORDER) for(const history of histories){
    const subject={...pet,...history};
    const plan=buildPlan({pet:subject,system:"gut",conditionId,urgency:"green",redFlags:[]});
    assert.ok(!plan.recommendations.some(r=>["herb","food","supplement","lifestyle"].includes(r.type)),conditionId);
    assert.equal(productsForCondition(conditionId,subject).picks.length,0);
  }
  for (const m of MODULES){
    const g=forConcern(m.id,species);
    assert.ok(g,m.id);
    const system=TRIAGE_TO_SYSTEM[m.id];
    assert.ok(system);
    let ctx=emptyContext(pet);
    const screen=nextQuestion(m,ctx)!;
    assert.equal(screen.id,"screen");
    for(const opt of screen.options.filter(o=>o.redFlag)){
      const result=buildOutcome(m,applyAnswer(ctx,screen,[opt]));
      assert.equal(result.urgency,"red");
      const plan=buildPlan({pet,system,concernId:m.id,urgency:result.urgency,redFlags:result.redFlags});
      assert.ok(plan.emergencyOverride);
      assert.ok(plan.recommendations.every(r=>["monitor","vet","avoid"].includes(r.type)));
      emergencies++;
    }
    ctx=applyAnswer(ctx,screen,[screen.options.find(o=>o.id==="none")!]);
    for(let n=0;n<9;n++){
      const q=nextQuestion(m,ctx);
      if(!q) break;
      const option=q.options.filter(o=>!o.redFlag).sort((a,b)=>(a.points??0)-(b.points??0))[0];
      ctx=applyAnswer(ctx,q,option?[option]:[]);
    }
    const result=buildOutcome(m,ctx);
    const plan=buildPlan({pet:{...pet,allergies:["Fish"]},system,concernId:m.id,urgency:result.urgency,redFlags:result.redFlags});
    assert.equal(plan.conditionTemplateId,g.id);
    assert.deepEqual(plan.whatToTrack,[g.track]);
    assert.doesNotMatch(JSON.stringify(plan),/sardines|fish.oil|white fish/i);
    assert.ok(!plan.recommendations.some(r=>["herb","food","supplement"].includes(r.type)));
    if(m.id==="urinary" || m.id==="eye" || (m.id==="appetite" && species==="cat")) assert.equal(result.urgency,"orange");
    if(m.id==="urinary") {
      for (const q of m.questions) for(const opt of q.options.filter(o=>q.id!=="screen" && (o.redFlag==="cantUrinate" || o.redFlag==="bloodUrine"))){
        const urgent=applyAnswer(ctx,q,[opt]);
        assert.equal(buildOutcome(m,urgent).urgency,"red");
        assert.equal(nextQuestion(m,applyAnswer(emptyContext(pet),q,[opt])),null);
        emergencies++;
      }
    }
    routes++;
  }
}
const due=checkInTime(4,0);
assert.equal(due,"1970-01-01T04:00:00.000Z");
assert.equal(checkInTime(1),undefined);
const row:TimelineEntry={id:"row",petId:"pet",title:"Care note · Cat ear discomfort",category:"symptom",date:"2026-12-15",time:"11:00",detail:observationDetail("Yesterday","Scratched twice",due)};
assert.equal(pendingCheckIns([row])[0].due,due);
assert.equal(pendingCheckIns([{...row,urgency:"red"}]).length,0);
const updated=followUpEntry(row,"Worse",row.date,"Now not passing urine");
assert.equal(pendingCheckIns([updated,row]).length,0);
assert.equal(warningHistory([updated,row]).length,1);
assert.equal(pendingCheckIns([{...row,detail:observationDetail("","text\nCheck-in due · "+due)}]).length,0);
console.log("Care guides passed",routes,"concern routes,",emergencies,"emergency scenarios.");
