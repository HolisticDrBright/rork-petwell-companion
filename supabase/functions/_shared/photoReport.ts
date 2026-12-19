// Shared by the app and Edge. Only controlled vocabulary can reach a pet record.
export const visibleFeatures: Record<string,Record<string,string[]>> = {
  ear: { surface:["pink","red","brown"], debris:["brown","black","yellow"], discharge:["clear","yellow","brown"] },
  skin: { surface:["pink","red","brown"], coat:["patchy","sparse"], texture:["flaky","crusted","moist","raised"] },
  teeth: { gums:["pink","red","pale","bluish"], buildup:["yellow","brown"], tooth:["white","yellow","brown"] },
  eye: { discharge:["clear","yellow","green","brown"], surface:["red","cloudy"], eyelids:["partly closed","closed"] },
  poop: { color:["brown","yellow","green","black","red"], shape:["formed","loose","watery","pellets"], material:["mucus","red streaks"] },
};
export const visualFlags = ["large_amount_of_blood","black_tarry_stool","pale_or_bluish_gums","severe_swelling","open_wound_active_bleeding"];
export const retakeTips:Record<string,string> = {
  ear:"Show one outer ear in indirect light. Leave the ear canal alone.",
  eye:"Use daylight without flash. Let your pet open their eye naturally.",
  teeth:"Only photograph teeth or gums already visible. Never force the mouth open.",
  skin:"Frame one patch and nearby coat in soft light.",
  poop:"Show the entire sample in natural light without touching it.",
};
export function ownScan(path:string,owner:string) {
  return path.split("/")[0]===owner && /^[a-zA-Z0-9-]+\/ai-scan-\d+-[a-z0-9]+\.jpg$/.test(path);
}
export type Feature = {feature:string;value:string;confidence:"high"|"medium"|"low"};
export function photoReport(raw:unknown, requested:string, safe=true, stage: "screen" | "detail" = "detail") {
  const r=(raw && typeof raw==="object"?raw:{}) as Record<string,unknown>;
  const rows=Array.isArray(r.observations)?r.observations:[];
  const flags=Array.isArray(r.observedRedFlags)?r.observedRedFlags:[];
  const observedRedFlags=visualFlags.filter(f=>flags.includes(f));
  const observations:Feature[]=[];
  const allowed=Object.prototype.hasOwnProperty.call(visibleFeatures,requested)?visibleFeatures[requested]:{};
  let valid=rows.length>0 && rows.length<=6 && flags.length>0 && flags.every(f=>f==="none"||visualFlags.includes(f));
  for (const o of rows) {
    if (o?.feature==="gums" && ["pale","bluish"].includes(o.value) && !observedRedFlags.includes("pale_or_bluish_gums")) observedRedFlags.push("pale_or_bluish_gums");
    if (!o || typeof o.feature!=="string" || !Object.prototype.hasOwnProperty.call(allowed,o.feature)
      || !allowed[o.feature].includes(o.value) || !["high","medium","low"].includes(o.confidence) || observations.some(p=>p.feature===o.feature)) {
      valid=false;
      continue;
    }
    // Sol's confidence in a secondary non-urgent detail is not an image
    // quality rating. Only the detail pass can author owner-facing rows.
    if (stage === "detail" && o.confidence !== "high") valid=false;
    observations.push({feature:o.feature,value:o.value,confidence:o.confidence});
  }
  // Photos have misread pale gums as pink. Never display, save, or hand off that inference.
  const details = observations.filter(o => !(o.feature === "gums" && o.value === "pink"));
  const clear=safe && details.some(o => o.confidence === "high") && valid && !observedRedFlags.length && r.area===requested && r.quality==="clear" && r.subject==="single_match";
  const mismatch=r.subject==="wrong_area" || r.subject==="other" || (typeof r.area==="string" && requested!==r.area);
  return {
    area:requested, quality:clear?"clear" as const:mismatch?"not_applicable" as const:"unclear" as const,
    subject:clear?"single_match":mismatch?"wrong_area":"uncertain",
    summary:clear?"Visible details to check against the photo.":mismatch?"This photo may show a different subject or area.":"There isn’t enough reliable detail to describe this photo.",
    observations:clear && stage==="detail"?details:[], observedRedFlags:observedRedFlags.length?observedRedFlags:["none"],
  };
}

// Use only reviewed-by-owner, structured notes. Never send the images again.
export function photoNote(area:string, features:Feature[]) {
  const r=photoReport({area,subject:"single_match",quality:"clear",observedRedFlags:["none"],observations:features},area);
  return r.quality==="clear"?"Photo check · "+area+" · "+r.observations.map(o=>o.feature+"="+o.value).join(", "):"";
}
export function compareNotes(a:{petId:string;detail?:string;imagePath?:string;date:string},b:typeof a) {
  if (a.petId!==b.petId || !a.imagePath || !b.imagePath || a.imagePath===b.imagePath || a.date>=b.date) return [];
  function parse(d?:string) {
    const line=d?.split("\n").at(-1);
    if(!line?.startsWith("Photo check · ")) return;
    const [,area,raw]=line.split(" · ");
    if (!area || !raw) return;
    const list=raw.split(", ").map(row=>{const [feature,value]=row.split("=");return {feature,value,confidence:"high" as const};});
    if (photoNote(area,list)===line) return {area,list};
  }
  const left=parse(a.detail),right=parse(b.detail);
  if (!left || !right || left.area!==right.area) return [];
  return left.list.flatMap(o=>{
    const other=right.list.find(p=>p.feature===o.feature);
    return other?[left.area+" · "+o.feature+"   "+o.value+" → "+other.value]:[];
  });
}
