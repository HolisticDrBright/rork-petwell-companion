import type {TimelineEntry} from "../types/pet";
import {realDate} from "./careJourney";
export const planTitle="Wellness · 30-day goal";
export const resultTitle="Wellness · daily observation";
export const nutritionTitle="Wellness · nutrition";
export const activityTitle="Wearable · daily totals";
export const supplyTitle="Wellness · supply check";
export const metrics=(species:string)=>species==="cat"
 ? ["Minutes of voluntary play","Meals finished","Grooming sessions noticed"]
 : ["Minutes of voluntary play","Meals finished","Minutes walked"];
export function whole(s:string,max:number,min=0){
  return /^\d{1,6}$/.test(s)&&+s>=min&&+s<=max;
}
export function validMeasure(goal:string,s:string){
  return whole(s,goal.startsWith("Minutes")?1440:100);
}
export function planSummary(logs:TimelineEntry[],petId:string,today:string){
  const history=logs.filter(e=>e.petId===petId && realDate(e.date,today)).sort((a,b)=>b.date.localeCompare(a.date));
  const plan=history.find(e=>e.title===planTitle);
  if(!plan)return;
  const [goal,target]=plan.detail?.split(" · ")??[];
  if(!goal||![...metrics("cat"),...metrics("dog")].includes(goal)||!target||!validMeasure(goal,target))return;
  const day=(Date.parse(today)-Date.parse(plan.date))/86400000+1;
  const daily=new Map<string,number>();
  for(const item of history) {
    if(item.title!==resultTitle||item.refId!==plan.id||item.date<plan.date||Date.parse(item.date)-Date.parse(plan.date)>=30*86400000)continue;
    const [name,value]=item.detail?.split(" · ")??[];
    if(name===goal && value && validMeasure(goal,value)&& !daily.has(item.date))daily.set(item.date,+value);
  }
  const describe=(from:number,to:number)=>{
    const rows=[...daily].filter(([date])=>{const n=(Date.parse(date)-Date.parse(plan.date))/86400000+1;return n>=from&&n<=to;});
    return rows.length?(rows.reduce((sum,[,v])=>sum+v,0)/rows.length).toFixed(1)+" average across "+rows.length+" logged days":"No observations";
  };
  return {plan,goal,target,day,count:daily.size,todayLogged:daily.has(today),baseline:describe(1,7),last:describe(Math.max(8,Math.min(day,30)-6),Math.min(day,30))};
}
export function supplyDate(today:string,left:string,daily:string,lead:string){
  const quantity=(s:string)=>/^\d{1,5}(?:\.\d{1,3})?$/.test(s);
  if(!realDate(today,today)||!quantity(left)||!quantity(daily)||+daily===0||!whole(lead,90))return;
  const days=Math.floor(+left*1000/Math.round(+daily*1000));
  if(days>3650)return;
  const offset=Math.max(0,days-Number(lead));
  const date=new Date(Date.parse(today)+offset*86400000).toISOString().slice(0,10);
  return {date,days,local:new Date(date+"T09:00:00").toISOString()};
}
export function parseWearable(input:string,today:string){
  const rows=input.trim().split(/\r?\n/);
  if(rows.shift()?.trim().toLowerCase()!=="date,active_minutes,sleep_minutes"||!rows.length||rows.length>31)return null;
  const seen=new Set<string>();
  const result=[];
  for(const row of rows){
    const [date,active,sleep,...extra]=row.split(",").map(x=>x.trim());
    if(extra.length||!realDate(date,today)||seen.has(date)||!whole(active,1440)||!whole(sleep,1440)||Number(active)+Number(sleep)>1440)return null;
    seen.add(date);
    result.push({date,detail:"Active "+Number(active)+" min · Sleep "+Number(sleep)+" min"});
  }
  return result.sort((a,b)=>b.date.localeCompare(a.date));
}
export function nutritionLog(score:string,meals:string,treats:string,target:string){
  if(!whole(score,9,1)||!whole(meals,50000)||!whole(treats,50000)|| (target && !whole(target,50000,1)))return;
  const amount=Number(meals)+Number(treats);
  return "Body condition "+score+"/9 · "+amount+" kcal ("+meals+" food + "+treats+" treats)"+(target?" · Clinic target "+target+" kcal · Difference "+(amount-Number(target))+" kcal":"");
}
