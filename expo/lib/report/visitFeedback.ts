// Plain text travels back via the owner's chosen channel. No bearer links,
// clinical attachments or account identifiers are included.
type Identity = {name:string;species:string};
const header=(p:Identity)=>"Petwell visit · "+p.name.replace(/[\r\n]+/g," ").trim()+" · "+p.species.toLowerCase();
export function feedbackTemplate(pet:Identity){
  return [header(pet),"Corrections or findings · ","Agreed next step · ","Recheck timing · ","When to call sooner · "].join("\n");
}
export function reviewFeedback(pet:Identity, text:string){
  const lines=text.trim().split(/\r?\n/).map(l=>l.trim());
  if(lines[0]!==header(pet)) return "Check the selected pet and keep the original visit header.";
  if(text.length>1800 || /https?:\/\/|[a-f0-9]{64}/i.test(text)) return "Remove private links and keep the note under 1,800 characters.";
  if(!lines.slice(1).some(l=>/^(Corrections or findings|Agreed next step|Recheck timing|When to call sooner) ·\s*\S/.test(l))) return "Add the clinic’s feedback after a field label.";
  return null;
}
