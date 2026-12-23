import { weeklyFocus } from "./wellnessFocus";
import type { Pet, TimelineEntry } from "../types/pet";
import { openConcerns, weeklyCounts } from "./checkIn";
import { currentWarnings } from "./safetySignals";

const interactions /* limited screening prompts */ = [
  {
    name: "Fish oil or omega-3", product: /\b(?:fish oil|salmon oil|sardine oil|anchovy oil|omega[- ]?3s?|potent sea|epa|dha)\b/i,
    drug: /\b(?:warfarin|heparin|anticoagulants?|blood thinners?|doxorubicin|nsaids?|meloxicam|metacam|carprofen|rimadyl|robenacoxib|onsior|aspirin)\b/i,
    url:"https://vcahospitals.com/foster/know-your-pet/fish-oil",
  },
  {
    name:"Glucosamine and chondroitin products",product:/\b(?:glucosamine|chondroitin|cosequin|dasuquin)\b/i,
    drug:/\b(?:warfarin|sertraline|insulin|vetsulin|lantus|glipizide|antidiabetics?)\b/i,
    url:"https://vcahospitals.com/know-your-pet/glucosamine",
  },
  {
    name:"Calcium supplements",product:/\b(?:calcium|caltrate)\b/i,
    drug:/\b(?:aspirin|levothyroxine|thyro[- ]?tabs|fluoroquinolones?|enrofloxacin|baytril|ciprofloxacin|marbofloxacin)\b/i,
    url:"https://vcahospitals.com/know-your-pet/calcium-supplements",
  },
  {name:"Probiotics",product:/\b(?:probiotics?|lactobacillus|bifidobacterium|saccharomyces)\b/i,drug:/\b(?:antibiotics?|antifungals?|amoxicillin|clavamox|cephalexin|doxycycline|metronidazole|fluconazole|itraconazole|ketoconazole)\b/i,url:"https://vcahospitals.com/know-your-pet/probiotics"},
  {name:"Milk thistle",product:/\b(?:milk[- ]thistle|silymarin|silybin|denamarin)\b/i,drug:/\b(?:metronidazole|flagyl)\b/i,url:"https://vcahospitals.com/know-your-pet/milk-thistle"},
  {name:"Melatonin",product:/\b(?:melatonin)\b/i,drug:/\b(?:amlodipine|benzodiazepines?|diazepam|alprazolam|cimetidine|ciprofloxacin|estrogens?|fluvoxamine|mexiletine|propofol|succinylcholine|warfarin)\b/i,url:"https://vcahospitals.com/know-your-pet/melatonin"},
  {name:"Lysine",product:/\b(?:lysine)\b/i,drug:/\b(?:arginine|calcium|caltrate)\b/i,url:"https://vcahospitals.com/know-your-pet/lysine"},
  {name:"St. John’s wort",product:/\b(?:st\.? john['’]?s wort|hypericum)\b/i,drug:/\b(?:amitriptyline|ssris?|maois?|fluoxetine|clomipramine|antifungals?|ketoconazole|amphotericin|antihistamines?|antihypertensives?|atenolol|amlodipine|antivirals?|benzodiazepines?|chemotherapy|cyclosporine?|digoxin|tacrolimus|warfarin|blood thinners?)\b/i,url:"https://vcahospitals.com/know-your-pet/st-johns-wort"},
];
export function combinationQuestions(medications:string[],proposal:string){
  return interactions.flatMap(r=>{
    const candidates=r.product.test(proposal) ? [...medications,proposal] : medications.some(m=>r.product.test(m)) ? [proposal] : [];
    const matches=[...new Set(candidates.flatMap(m=>m.match(new RegExp(r.drug.source,"gi"))??[]))];
    return matches.length ? [{name:r.name, matches, url:r.url}] : [];
  });
}

export function realDate(date:string,today:string){
  return /^\d{4}-\d\d-\d\d$/.test(date) && date<=today && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0,10)===date;
}
export const labTitle="Lab report · owner entry";
export const photoTitle="Photo comparison · owner entry";
export const replyTitle="Visit feedback · unverified";
export interface Analyte { test:string; value:number; unit:string; low:number; high:number; flag:string }
export function readPanel(input:string):Analyte[] | null {
  const records:Analyte[]=[];
  const seen=new Set<string>();
  const lines=input.trim().split(/\r?\n/);
  if(lines.length>20 || input.length>2000) return null;
  for (const line of lines) {
    const cells=line.split(/[|\t]/).map(c=>c.trim());
    const [test,result,unit,min,max]=cells;
    if (cells.length!==5 || !/^[\p{L}][\p{L}\d .%()/+-]{0,38}$/u.test(test) ||
      !/^[\p{L}\d%/µ^.* -]{1,20}$/u.test(unit) || seen.has(test.toLowerCase())) return null;
    if(![result,min,max].every(s=>/^-?(?:\d{1,9}(?:\.\d{1,6})?|\.\d{1,6})$/.test(s))) return null;
    const [value,low,high]=[result,min,max].map(Number);
    if(low>=high) return null;
    records.push({test,value,unit,low,high,flag:value<low?"Below range":value>high?"Above range":"In range"});
    seen.add(test.toLowerCase());
  }
  return records;
}
export function panelDetail(lab:string,panel:Analyte[]){
  return ["Lab · "+lab.trim(), ...panel.map(r=>[r.test,r.value,r.unit,r.low,r.high,r.flag].join(" | "))].join("\n");
}
export function previousLab(logs:TimelineEntry[],date:string,lab:string,row:Analyte){
  const key="Lab · "+lab.trim();
  for(const entry of logs.filter(e=>e.title===labTitle && e.category==="vet" && e.date<date).sort((a,b)=>b.date.localeCompare(a.date))){
    const [name,...lines]=(entry.detail??"").split("\n");
    if (name!==key) continue;
    const past=readPanel(lines.map(line=>line.split(" | ").slice(0,5).join(" | ")).join("\n"))?.find(p=>
      p.test.toLowerCase()===row.test.toLowerCase() && p.unit===row.unit && row.low===p.low && row.high===p.high);
    if(past) return {date:entry.date,value:past.value};
  }
}

export function careSummary(pet:Pet, timeline:TimelineEntry[], today:string, goals:readonly string[] = []) {
  const logs=timeline.filter(e=>e.petId===pet.id && realDate(e.date,today)).sort((a,b)=>b.date.localeCompare(a.date));
  const recent=logs.filter(e=>Date.parse(today)-Date.parse(e.date)<7*86400000);
  const weights=logs.filter(e=>e.category==="weight" && (e.value??0)>0);
  const prior=weights.find(e=>e.date!==weights[0].date);
  const weight=weights[0] ? [prior,weights[0]].filter(Boolean).map(e=>e!.date+" · "+e!.value+" lb").join(" → ") : "No weight logged";
  const open=openConcerns(logs);
  const focus=weeklyFocus(pet.id,logs,today,goals);
  const questions=[
    ...focus.questions,
    pet.species==="cat" ? "Any changes in jumping, grooming or litter box habits?" : "Any change in walks, stairs or getting up after rest?",
    "How are appetite, sleep, breath and chewing compared with usual?",
    (pet.ageYears > 0 ? "At "+pet.ageYears+" years, what " : "What ")+"body condition, muscle checks and screening schedule fit "+pet.name+"?",
  ];
  if(pet.conditions.length) questions.push("What should we watch for with "+pet.conditions.join(", ")+"?");
  const counts=weeklyCounts(logs,today);
  const alerts=currentWarnings(logs,today);
  const start=new Date(Date.parse(today)-6*86400000).toISOString().slice(0,10);
  const report=[
    pet.name+" · "+pet.species+" · "+start+" to "+today,
    ...alerts.map(a=>"Reported warning · "+a.label+" · "+a.date+". Seek emergency care if current."),
    "Owner records only. Missing days are unknown. This does not assess health.",
    "Days logged in this week and the previous week",
    ...counts.map(r=>r.label+" · "+r.recent+" vs "+r.prior),
    ...(!recent.length?["No records this week."]:[]),
    ...focus.report,
    "Weight history · "+weight,
    "Open notes across available history · "+open.length,
    ...open.slice(0,3).map(e=>e.date+" · "+e.title),
    ...recent.filter(e=>e.title.startsWith("Follow-up ·") || e.title===labTitle || e.title===photoTitle || e.title.startsWith("Wellness ·") || e.title.startsWith("Wearable ·")).slice(0,5).map(e=>e.date+" · "+e.title+" · "+(e.detail??"")),
    "Questions for our vet",...questions
  ].join("\n");
  return {report,weight,open,questions,latestVisit:logs.find(e=>e.category==="vet" && e.title.startsWith("Vet visit:"))?.date, days:new Set(recent.map(e=>e.date)).size};
}
