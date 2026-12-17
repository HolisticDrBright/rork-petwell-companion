import "./visionWellness.test";
import type {TimelineEntry} from "../types/pet";
import "./pathways.test";
import "./careJourney.test";
import "./shoppingGuide.test";
import assert from "node:assert/strict";
import {patternEvidence} from "../lib/integrative/patterns";
import {currentWarnings,warningSigns,warningHistory} from "../lib/safetySignals";
import {openConcerns, followUpEntry, weeklyCounts} from "../lib/checkIn";
import {compileReport} from "../lib/report/compile";
import {computeHealthScore} from "../lib/health/score";
import {HOUSEHOLD_PLANS,TRIAL_DAYS,planForOwnedPets,capacityForProduct,alternativeMonthly} from "../lib/purchases/plans";

assert.equal(patternEvidence({supportingSignals:["itching"]}),"1 observation");
assert.equal(patternEvidence({supportingSignals:["itching","diet change","skin history"]}),"3 observations");

const date = "2026-12-01";
const concern:TimelineEntry = {id:"note-1",petId:"miso",date,time:"12:00",title:"No vomiting and trouble breathing",category:"symptom"};
for (const note of ["No urine", "Can’t pee", "straining to urinate", concern.title,
  "Breathing normally, but collapsed", "Not breathing", "Gasping", "ate xylitol", "seizure"]) {
  assert.ok(warningSigns(note).length,note);
}
for (const note of ["No vomiting or limping today", "No seizures", "No trouble breathing", "Peeing normally"]) {
  assert.deepEqual(warningSigns(note),[],note);
}
const closed=followUpEntry(concern,"Resolved",date);
assert.equal(closed.refId,concern.id);
assert.ok(!closed.title.includes(concern.id));
assert.equal(openConcerns([closed,concern]).length,0);
assert.equal(currentWarnings([concern,closed],date).length,0);
assert.equal(warningHistory([concern,closed]).length,1);
assert.equal(currentWarnings([concern,followUpEntry(concern,"Better",date)],date).length,1);
assert.equal(currentWarnings([concern],"2026-12-16").length,0);
assert.deepEqual(weeklyCounts([concern,closed,{...concern,id:"two"},{...concern,date:"2026-11-24"}],date),[{label:"Symptoms",recent:1,prior:1}]);
for(const species of ["cat","dog"] as const) {
  const pet={name:"Pip",species,weightLb:10,ageYears:4,conditions:[],breed:"Test",sex:"Unknown",photo:"",status:"",statusNote:""};
  const report=compileReport({pet,allergies:["Chicken"],conditions:[],timeline:[concern],generatedAt:date,triage:null,scans:[],medications:[]});
  assert.deepEqual(report.redFlagsAbsent,[]);
  assert.match(report.redFlagsPresent.join(" "),/Trouble breathing/);
  const score=computeHealthScore(pet,[concern,{...concern,title:"Vomiting and limping"}],undefined,date);
  assert.equal(score.overall,null);
  assert.equal(computeHealthScore(pet,[{...concern,title:"No vomiting or limping today"}],undefined,date).overall,null);
}
assert.deepEqual(HOUSEHOLD_PLANS.map(p=>p.monthly),[999,1499,1999]);
assert.equal(TRIAL_DAYS,14);
assert.equal(alternativeMonthly(1),1000);
assert.equal(alternativeMonthly(5),3000);
assert.deepEqual([1,2,4,5,55].map(n=>planForOwnedPets(n).id),["individual","family","family","unlimited","unlimited"]);
assert.equal(capacityForProduct("A_CREATOR_CODE"),0);
assert.equal(capacityForProduct("petwell_unlimited_monthly"),Infinity);
assert.throws(()=>planForOwnedPets(-1));
console.log("Care safety, follow-up, report and household preview checks passed.");
