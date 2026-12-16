import {readPanel} from "./careJourney";

export function draftRows(raw:unknown) {
  if(!Array.isArray(raw)||!raw.length||raw.length>20)return null;
  const result:string[]=[];
  for(const r of raw) {
    const fields=[r?.test,r?.value,r?.unit,r?.low,r?.high];
    if(fields.some(s=>typeof s!=="string"||!s.trim()||/[|\t\n\r]/.test(s)))return null;
    result.push(fields.join(" | "));
  }
  const lines=result.join("\n");
  return readPanel(lines)?lines:null;
}
