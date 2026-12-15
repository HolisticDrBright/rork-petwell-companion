import {feedbackTemplate} from "../lib/report/visitFeedback";
import {contactLine,isMedicalIdCard,medicationLine,petSummaryLine} from "../lib/medicalId";
import {isVetVisitPackage} from "../lib/report/visitPackage";

// The host serves static files only. A token is never included in paths,
// analytics, browser storage, error messages or third-party requests.
const rpc = document.body.dataset.rpc!;
const clinical = rpc === "get_shared_pet_medical_id";
const record = document.querySelector("article")!;
const banner = document.querySelector("[role=status]")!;
const retry = document.querySelector("button")!;
const printPage = document.querySelector<HTMLButtonElement>("#print")!;
const join = (...parts:unknown[])=>parts.filter(Boolean).join(" · ");
function render(data:unknown) {
  const content = document.createDocumentFragment();
  function line(tag:string, text:string) {
    const element = document.createElement(tag);
    element.textContent = text;
    content.append(element);
  }
  function group(label:string, rows:string[]) {
    line("h2",label);
    const visible = rows.filter(Boolean);
    (visible.length ? visible : ["No entry provided"]).forEach(item=>line("p",item));
  }
  if (clinical && isMedicalIdCard(data)) {
    line("h1", data.pet.name);
    line("p",petSummaryLine(data.pet));
    group("Allergies",data.allergies.map(a=>join(a.label,a.severity,a.detail)));
    group("Medications",data.medications_shared ? data.current_meds.map(medicationLine) : ["Not shared"]);
    group("Conditions",data.chronic_conditions.map(c=>join(c.label,c.detail)));
    group("Emergency clinic",[contactLine(data.emergency_vet)]);
    group("Primary veterinarian",[contactLine(data.primary_vet)]);
    group("Owner contacts",data.owner_contacts.map(contactLine));
    if (data.notes) group("Owner notes",[data.notes]);
    group("Recent vaccines",data.recent_vaccines.map(v=>join(v.name,v.date,v.detail)));
    if (data.microchip_number) group("Microchip",[data.microchip_number]);
    if (data.blood_type) group("Reported blood type",[data.blood_type]);
    line("small","Generated "+data.generated_at);
  } else if (!clinical && isVetVisitPackage(data)) {
    const r = data.report;
    line("h1",join(r.pet.name,r.pet.species));
    line("p",join(r.pet.breed,r.pet.sex,r.pet.weightLb>0?r.pet.weightLb+" lb":""));
    line("small","Visit summary prepared "+r.generatedAt);
    if (r.concernSummary) group("Concern",[r.concernSummary]);
    group("Reported warning signs",r.redFlagsPresent.length?r.redFlagsPresent:["Other signs may be unknown."]);
    group("Allergies",r.allergies);
    group("Medications",r.medications.map(m=>join(m.name,m.purpose,m.status)));
    group("Conditions",r.conditions);
    group("Dated observations",r.timeline.map(e=>join(e.date,e.title,e.detail)));
    group("Questions for the vet",r.questions);
    if(data.schedules.length) group("Care schedule",data.schedules.map(s=>join(s.title,s.dateTime,s.amount,s.confirmed?"Completed":"Unconfirmed")));
    if(data.weight_history.length) group("Weights",data.weight_history.map(s=>join(s.date,s.pounds+" lb")));
    if(r.scans.length) group("Scans",r.scans.map(s=>join(s.date,s.type,s.note)));
    for (const photo of data.photos) {
      const img=document.createElement("img");
      img.src=photo.dataUrl;
      img.alt=photo.label;
      content.append(img);
      line("p",photo.label);
    }
    line("h2","Return a visit note");
    line("p","Copy the template below, fill it in using your clinic’s secure channel and send it to the owner. Keep the first line. The owner can review it in Care plan under Visit feedback.");
    feedbackTemplate(r.pet).split("\n").forEach(row=>line("p",row));
    if (data.citations.length) group("References",data.citations.map(c=>join(c.title,c.publisher,c.url)));
  } else throw Error("Unsupported record");
  record.replaceChildren(content);
  printPage.hidden=false;
}

let lastRequest:AbortController|undefined;
function clearRecord(){
  lastRequest?.abort();
  record.replaceChildren();
  printPage.hidden=true;
}
async function refresh() {
  clearRecord();
  retry.hidden=true;
  const token = location.hash.slice(1);
  if(!/^[a-f0-9]{64}$/.test(token)) {
    banner.textContent="Open the complete private link from the owner.";
    return;
  }
  const request = lastRequest = new AbortController();
  const timer = setTimeout(()=>request.abort(),12000);
  banner.textContent="Checking access…";
  try {
    const res=await fetch("__HOST__/rest/v1/rpc/"+rpc,{
      method:"POST",credentials:"omit",referrerPolicy:"no-referrer",cache:"no-store",redirect:"error",
      headers:{"Content-Type":"application/json",apikey:"__PUBLIC_KEY__"},
      body:JSON.stringify({p_token:token}),signal:request.signal,
    });
    if(!res.ok) throw Error("Request failed");
    const data=await res.json();
    if(lastRequest!==request || document.hidden || location.hash.slice(1)!==token) return;
    if(data===null) {
      banner.textContent="Link unavailable. It may have expired or the owner may have turned it off.";
      return;
    }
    render(data);
    banner.textContent="Owner-provided information · Confirm details with the owner and veterinarian.";
  } catch {
    if(lastRequest===request) {
      banner.textContent="Couldn’t verify this record. Check your connection and try again.";
      retry.hidden=false;
    }
  } finally {clearTimeout(timer);}
}
retry.onclick=()=>void refresh();
printPage.onclick=()=>window.print();
addEventListener("hashchange",()=>void refresh());
addEventListener("pagehide",clearRecord);
addEventListener("pageshow",()=>void refresh());
document.addEventListener("visibilitychange",()=>document.hidden?clearRecord():void refresh());
setInterval(()=>{if(!document.hidden) void refresh();},30000);
