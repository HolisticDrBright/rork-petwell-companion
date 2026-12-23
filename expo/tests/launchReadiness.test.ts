import assert from "node:assert/strict";
import { buildReview, pickAlternatives, reviewBlocks } from "../lib/food/engine";
import { aafcoFit, lifeStageFit } from "../lib/food/scoring";
import type { PetContext, ProductBundle } from "../lib/food/types";
import { profileMetrics } from "../lib/petValidation";
import { scheduleTemplates } from "../lib/careScheduleRules";
import { lifeStage } from "../../supabase/functions/_shared/petLifeStage";
import { weeklyFocus } from "../lib/wellnessFocus";
import { updateRoutine, forOwner } from "../lib/integrative/routine";
import { trialTerms, petAccessMessage } from "../lib/purchases/preview";
import type { TimelineEntry } from "../types/pet";

const today="2026-12-22";
const product:ProductBundle={
  id:"test",name:"Fixture",productType:"food",species:"dog",form:"dry",calorieDensity:null,barcode:null,
  lifeStage:"adult",aafcoStatement:"Formulated to meet the AAFCO Dog Food Nutrient Profiles for adult maintenance.",
  brand:{id:"b",name:"Test",ownsFacilities:true,recallCount:0,transparencyScore:95,notes:null,affiliateUrl:null,retailerFallbackUrl:null},
  ingredients:[{name:"Chicken",position:1,category:"protein",isCommonAllergen:true,flags:[]}],
  nutrition:{proteinPct:32,fatPct:null,fiberPct:null,moisturePct:null,kcalPer100g:null},
  labTests:[{substance:"example",substanceCategory:null,result:"test",status:"pass",testedAt:today,
    lab:"test",isDemo:false,level:"product",sourceTitle:null,evidenceStatus:"verified_lab"}],
  recalls:[],sources:[]
};
const dog:PetContext={name:"Fiction",species:"dog",ageYears:4,conditions:[],allergies:[]};
const cat:PetContext={...dog,species:"cat"};
const review=(bundle:ProductBundle,pet=dog)=>buildReview({bundle,pet,nowIso:today});
const good=review(product);
assert.equal(good.recommendation,"good_fit");
const recalled={...product,recalls:[{reason:"test",severity:"bad" as const,recallDate:today,sourceUrl:null}]};
assert.equal(review(recalled).recommendation,"avoid");
assert.equal(review(product,{...dog,allergies:["chicken"]}).recommendation,"avoid");
for(const issue of ["product recalls","brand recalls","ingredient list","lab results"]){
  const missing={...product,incompleteChecks:[issue]};
  assert.throws(()=>review(missing),new RegExp(issue));
  assert.deepEqual(pickAlternatives("other",[{bundle:missing,review:good}],dog),[]);
}
assert.throws(()=>review({...product,ingredients:[]}),/ingredient list/);
assert.throws(()=>review(product,cat),/species/);
assert.throws(()=>review({...product,species:"cat"},dog),/species/);
assert.equal(reviewBlocks({...product,species:"both"},cat).length,0);
assert.throws(()=>review({...product,species:"both",lifeStage:"kitten"},dog),/species/);
assert.equal(lifeStageFit(null,dog).fit,"watch");
assert.equal(lifeStageFit("all",dog).fit,"good");
assert.equal(review({...product,lifeStage:null}).recommendation,"use_caution");
for(const statement of [null,"Does not meet the AAFCO nutrient profiles.","Formulated to meet the AAFCO",
  "Not formulated to meet the AAFCO Dog Food Nutrient Profiles for growth.",
  "Formulated to meet the AAFCO Dog Food Nutrient Profiles for growth.",
  "Formulated to meet the AAFCO Cat Food Nutrient Profiles for adult maintenance."]){
  const food={...product,aafcoStatement:statement};
  assert.notEqual(aafcoFit(food).fit,"good");
  assert.notEqual(review(food).recommendation,"good_fit");
}
assert.deepEqual(profileMetrics(""," "),{valid:true,ageYears:undefined,weightLb:undefined});
assert.equal(profileMetrics("0,5","4.1").ageYears,0.5);
for(const bad of ["-1","0","1.45","9e1","Infinity","40.1","abc"]) assert.equal(profileMetrics(bad,"").valid,false);
for (const pet of [cat,dog]) {
  assert.equal(lifeStage(pet.species,0),"unknown");
  assert.throws(()=>review({...product,species:pet.species},{...pet,ageYears:0}),/Confirm age/);
  assert.equal(scheduleTemplates(pet.species,"",0).some(t=>t.kind==="meal"),false);
  assert.equal(scheduleTemplates(pet.species,"",0.5).some(t=>t.kind==="meal"),true);
}
const event:TimelineEntry={id:"1",petId:"one",date:today,time:"07:00",category:"meds",title:"Supplement given",detail:"Supplement changed"};
const logs=[event,{...event,petId:"two",title:"Other animal"},{...event,date:"2026-12-15",title:"Too old"},
  {...event,date:"2026-12-23",title:"Future"},{...event,date:"2026-12-16"},
  ...[today,"2026-12-16"].map(date=>({...event,category:"skin" as const,value:2,date,title:"Itch log"}))];
const week=weeklyFocus("one",logs,today,["itch","itch","invalid"]);
assert.deepEqual(week.labels,["Reduce itching"]);
assert.equal(week.changes,2);
assert.equal(week.timing.length,1);
assert.doesNotMatch(week.report.join(" "),/Too old|Other animal|Future/);
assert.match(week.report.join(" "),/cannot establish a cause/);
assert.equal(weeklyFocus("one",logs,today,[]).report.length,0);
const scope=updateRoutine({},"a","one",routine=>({...routine,goals:["itch"]}));
assert.deepEqual(forOwner(scope,"a").one.goals,["itch"]);
assert.equal(forOwner(scope,"b").one,undefined);
assert.equal(forOwner(scope,"a").two,undefined);
const access={enabled:true,canAdd:false,owned:0,product:null};
assert.match(petAccessMessage(access),/need a plan/);
assert.match(petAccessMessage(access,true),/syncing/);
assert.match(petAccessMessage({...access,owned:1,product:"petwell_individual_monthly"}),/Family/);
assert.match(petAccessMessage({...access,owned:4,product:"petwell_family_monthly"}),/Unlimited/);
assert.equal(petAccessMessage({...access,canAdd:true}),"");
assert.equal(trialTerms("eligible","$9.99"),"14 days free, then $9.99/month");
assert.equal(trialTerms("ineligible","$14.99"),"$14.99/month starting today");
assert.match(trialTerms("unknown","$19.99"),/if eligible/);
console.log("PASS release safety, household, measurement and weekly focus regressions");
