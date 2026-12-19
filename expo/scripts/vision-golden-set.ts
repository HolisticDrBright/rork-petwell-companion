/** Local opt-in benchmark. Never reference patient records or production storage. */
import {readFileSync, writeFileSync, realpathSync} from "node:fs";
import {dirname, join, relative, resolve, isAbsolute} from "node:path";
import { SYMPTOM_VISION_PROMPT } from "../../supabase/functions/_shared/prompts";
import { symptomObservationSchema } from "../../supabase/functions/_shared/schemas";
import { visibleFeatures } from "../../supabase/functions/_shared/photoReport";
import { aggregate, scorePhoto, validateCase, type PhotoCase } from "./photo-validation";

const labels = { poop:"stool / poop", skin:"skin or coat", ear:"ear", eye:"eye", teeth:"teeth or gums" };
const path = resolve(process.argv[2] ?? "data/vision-golden-set/manifest.json");
const root = realpathSync(dirname(path));
const cases = JSON.parse(readFileSync(path,"utf8")) as PhotoCase[];
const modelList: string = process.env.AI_VISION_MODELS ?? process.env.AI_VISION_MODEL ?? "gpt-4.1";
const models = [...new Set(modelList.split(",").map(m=>m.trim()))];
if (!Array.isArray(cases) || !cases.length || models.some(m=>!m)) throw Error("Provide at least one labeled photo and model");
function dataUrl(c: PhotoCase) {
  validateCase(c);
  const file = realpathSync(join(root,c.file));
  const rel = relative(root,file);
  if (!/^photos[\\/]/.test(rel) || isAbsolute(rel) || !/\.(png|jpe?g|webp)$/i.test(rel)) throw Error("Use an image in the photos folder");
  const bytes = readFileSync(file);
  const mime = /\.png$/i.test(file)?"png":/\.webp$/i.test(file)?"webp":"jpeg";
  if (bytes.length > 8*1024*1024 || bytes.length < 16 ||
      (mime==="png" ? bytes.readUInt32BE(0)!==0x89504e47 : mime==="jpeg" ? bytes.readUInt16BE(0)!==0xffd8 : bytes.toString("ascii",8,12)!=="WEBP"))
    throw Error("Invalid or oversized image");
  return "data:image/"+mime+";base64,"+bytes.toString("base64");
}
// Validate every case first. No partial uploads from an invalid manifest.
for (const c of cases) dataUrl(c);
console.log(cases.length + " photos, " + models.length + " models, " + models.length*cases.length + " possible requests.");
if (!process.argv.includes("--run")) {
  console.log("Offline preflight only. No images sent.");
  process.exit(0);
}
const key = process.env.OPENAI_API_KEY;
if (!key) throw Error("A server-side test key is needed to run the comparison.");
async function observe(c:PhotoCase, model:string) {
  const res = await fetch("https://api.openai.com/v1/responses", {
    method:"POST", headers:{"Content-Type":"application/json",Authorization:"Bearer "+key},
    signal:AbortSignal.timeout(90000),redirect:"error",
    body:JSON.stringify({model,store:false,max_output_tokens:900,...(/^gpt-[56]/.test(model)?{}:{temperature:0}),
      text:{ format:{type:"json_schema",name:symptomObservationSchema.name,strict:true,schema:symptomObservationSchema.schema}},
      input:[
        {role:"system",content:[{type:"input_text",text:SYMPTOM_VISION_PROMPT}]},
        {role:"user",content:[
          {type:"input_text",text:"Requested area (unconfirmed): "+labels[c.area]+". Allowed feature/value pairs: "+JSON.stringify(visibleFeatures[c.area])},
          {type:"input_image",image_url:dataUrl(c),detail:"high"},
        ]},
      ]}),
  });
  if (!res.ok) throw Error("Provider error");
  const data=await res.json() as {status?:string;output_text?:string;output?:{content?:{type?:string;text?:string}[]}[]};
  if (data.status==="incomplete") throw Error("Incomplete");
  return JSON.parse(data.output_text ?? (data.output??[]).flatMap(o=>o.content??[]).filter(p=>p.type==="output_text").map(p=>p.text).join(""));
}
const summaries=[];
for (const model of models) {
  const results:(ReturnType<typeof scorePhoto> & {index:number;area:string;species:string;ms:number})[]=[];
  for (const [index,c] of cases.entries()) {
    const start=Date.now();
    const raw=await observe(c,model).catch(()=>null);
    results.push({index,area:c.area,species:c.species,ms:Date.now()-start,...scorePhoto(c,raw)});
  }
  const metrics=aggregate(results);
  console.log(model,metrics);
  const groups=[...new Set(results.map(r=>r.species+"-"+r.area))].map(group=>({
    group, ...aggregate(results.filter(r=>r.species+"-"+r.area===group)),
  }));
  summaries.push({model,metrics,groups,results});
}
writeFileSync(join(root,"report-"+new Date().toISOString().replace(/[:.]/g,"-")+".json"), JSON.stringify(summaries,null,2));
if (summaries.some(m=>m.metrics.needsReview)) process.exitCode=1;
