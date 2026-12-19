import {aiService} from "@/services/aiService";
import {pickPanel} from "@/services/pickPanel";
import {draftRows} from "@/lib/labDraft";
import { useState } from "react";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { Linking, Text, TextInput, View, Pressable } from "react-native";
import { FormScrollView } from "@/components/FormScrollView";
import { WellnessRoadmap } from "@/components/WellnessRoadmap";
import { NoPetSelected } from "@/components/NoPetSelected";
import { UrgentNotice } from "@/components/UrgentNotice";
import { Card, LoadFailed, PrimaryButton } from "@/components/ui";
import { SaveStatus } from "@/components/SaveStatus";
import { usePets } from "@/providers/PetProvider";
import { useCareWarning } from "@/hooks/useCareWarning";
import { useSaveAction } from "@/hooks/useSaveAction";
import { careSummary, combinationQuestions, labTitle, panelDetail, previousLab, readPanel, realDate, replyTitle } from "@/lib/careJourney";
import { feedbackTemplate, reviewFeedback } from "@/lib/report/visitFeedback";
import { shareReport } from "@/lib/report/export";
import { warningSigns } from "@/lib/safetySignals";
import { GUIDES } from "@/lib/integrative/pathways";
import { holdCopy } from "@/lib/integrative/eligibility";
import type { Pet } from "@/types/pet";
import Colors, { Fonts, Space } from "@/constants/colors";

const field={...Fonts.body,padding:12,borderRadius:12,backgroundColor:Colors.cream2,minHeight:48};
const sections=["My plan","Weekly report","Labs","Interactions","Visit feedback"];
export default function CarePlan(){
  const {selectedPet}=usePets();
  const {part}=useLocalSearchParams<{part?:string}>();
  return selectedPet ? <Journey key={selectedPet.id+part} pet={selectedPet} start={part}/> : <NoPetSelected/>;
}

function Journey({pet,start}:{pet:Pet;start?:string}){
  const router=useRouter();
  const {timeline,timelineLoading,timelineFailed,retryTimeline,todayIso:today,addLog}=usePets();
  const care=useCareWarning();
  const {runSave,saving,saveError}=useSaveAction();
  const [tab,setTab]=useState(start && sections.includes(start)?start:sections[0]);
  const [date,setDate]=useState(today);
  const [lab,setLab]=useState("");
  const [values,setValues]=useState("");
  const [reading,setReading]=useState(false);
  const [labNotice,setLabNotice]=useState("");
  const [imported,setImported]=useState(false);
  const [reviewed,setReviewed]=useState(false);
  const [product,setProduct]=useState("");
  const [extra,setExtra]=useState("");
  const [reply,setReply]=useState("");
  const [feedback,setFeedback]=useState("");
  const logs=timeline.filter(e=>e.petId===pet.id);
  const summary=careSummary(pet,logs,today);
  const panel=readPanel(values);
  const detail=panel ? panelDetail(lab,panel) : "";
  const duplicate=logs.some(e=>e.title===labTitle && e.date===date && e.detail===detail);
  const samePanel=logs.some(e=>e.title===labTitle && e.date===date && e.detail?.startsWith("Lab · "+lab.trim()+"\n"));
  const meds=[...new Set(care.medications)];
  const matches=combinationQuestions([...meds,extra],product);
  const replyError=reviewFeedback(pet,reply);
  const replyDuplicate=logs.some(e=>e.title===replyTitle && e.detail===reply.trim());
  const flag=warningSigns(tab==="Visit feedback"?reply:tab==="Interactions"?extra+". "+product:"")[0];
  const saveRecord=(title:string,body:string,day:string)=>void runSave(async()=>{
    await addLog(pet.id,{id:"record-"+Date.now(),petId:pet.id,date:day,time:new Date().toLocaleTimeString(),category:"vet",title,detail:body,urgency:flag?"red":undefined});
    setFeedback("Added to "+pet.name+"’s timeline.");
    if(title===labTitle) {setValues("");setImported(false);setLabNotice("");setReviewed(false);} else setReply("");
  });
  return <FormScrollView keyboardShouldPersistTaps="handled" style={{backgroundColor:Colors.cream}} contentContainerStyle={{padding:Space.md,gap:14,paddingBottom:72}}>
    <Stack.Screen options={{headerShown:true,title:"Care plan"}}/>
    <Text style={Fonts.h2}>{pet.name}’s care</Text>
    <UrgentNotice label={flag||care.alert}/>
    <View style={{flexDirection:"row",flexWrap:"wrap",gap:6}}>
      {sections.map(s=><Pressable disabled={saving} accessibilityRole="button" key={s} accessibilityState={{selected:s===tab}} onPress={()=>{setTab(s);setFeedback("");}}
        style={{padding:12,borderRadius:16,backgroundColor:tab===s?Colors.teal800:Colors.cream2}}>
        <Text style={{...Fonts.small,fontWeight:"700",color:s===tab?"white":Colors.ink}}>{s}</Text>
      </Pressable>)}
    </View>
    {timelineFailed?<LoadFailed title="Records unavailable" subtitle="Reconnect to see this pet’s history." onRetry={retryTimeline}/>:timelineLoading?<Text>Loading records…</Text>:<>
    {tab==="My plan" && <>
      {!care.alert && <WellnessRoadmap pet={pet} logs={logs} today={today} hold={care.hold} review={()=>setTab("Interactions")}/>}
      <Card style={{gap:10}}>
        <Text style={Fonts.h3}>Healthy aging</Text>
        <Text style={Fonts.body}>{pet.species==="cat"?"Cat":"Dog"} · {pet.breed} · {pet.ageYears} years</Text>
        <Text style={Fonts.body}>Weight · {summary.weight}</Text>
        <Text style={Fonts.body}>Last visit logged · {summary.latestVisit??"No visit on file"}</Text>
        <Text style={Fonts.body}>{summary.days} of 7 days logged · {summary.open.length} open notes</Text>
        <Text style={Fonts.small}>Questions to review with your veterinarian</Text>
        {summary.questions.map(q=><Text key={q} style={Fonts.body}>{q}</Text>)}
        <PrimaryButton label="30-day plan, nutrition and refills" onPress={()=>router.push("/wellness")}/>
        <PrimaryButton label="Log weight" variant="outline" onPress={()=>router.push("/log?type=weight")}/>
        <PrimaryButton label="Record a vet visit" variant="outline" onPress={()=>router.push("/log?type=vet")}/>
      </Card>
      {care.alert && care.hold && <Card><Text style={Fonts.body}>{holdCopy[care.hold]}</Text></Card>}
      <Text style={Fonts.h3}>What to follow up</Text>
      {!summary.open.length && <Text style={Fonts.bodySoft}>Choose a concern to start a care note. Track one change at a time.</Text>}
      {summary.open.slice(0,4).map(e=>{
        const guide=GUIDES.find(g=>(g.species==="both"||g.species===pet.species) && (e.title==="Care note · "+g.title || e.title.startsWith("Triage: "+g.title+" — ")));
        const last=logs.find(l=>l.refId===e.id && l.title.startsWith("Follow-up ·"));
        return <Card key={e.id} style={{gap:8}}>
          <Text style={Fonts.h3}>{e.title}</Text>
          <Text style={Fonts.body}>{e.date} · {e.detail?.split("\nCheck-in due · ")[0]}</Text>
          {last && <Text style={Fonts.body}>{last.date} · {last.title}</Text>}
          {last?.title==="Follow-up · Worse" && <Text accessibilityRole="alert" style={Fonts.body}>Call your veterinarian now about worsening signs.</Text>}
          {guide && <><Text style={Fonts.body}>{guide.escalate}</Text><Text style={Fonts.body}>Track · {guide.track}</Text>
          {!care.alert && !care.unavailable && !["red","orange"].includes(e.urgency??"") && last?.title!=="Follow-up · Worse" && <Text style={Fonts.body}>{guide.action}</Text>}
          <Text style={Fonts.small}>{guide.question}</Text></>}
          <PrimaryButton label="Review and update" variant="outline" onPress={()=>router.push({pathname:"/health-score",params:{petId:pet.id,focus:e.id}})}/>
        </Card>;
      })}
      <PrimaryButton label="All check-ins and photos" onPress={()=>router.push("/health-score")}/>
      {!care.alert && <PrimaryButton label="Choose a care guide" variant="outline" onPress={()=>router.push("/protocols")}/>}
    </>}
    {tab==="Weekly report" && <Card style={{gap:12}}>
      <Text style={Fonts.h3}>Seven-day summary</Text>
      <Text selectable style={Fonts.body}>{summary.report}</Text>
      <Text style={Fonts.small}>Review these private details before sharing. Includes up to three open notes and five recent updates or records.</Text>
      <PrimaryButton label="Share weekly report" onPress={async()=>{if(await shareReport(summary.report,"Petwell weekly report")==="none")setFeedback("Sharing unavailable. Select the text above to copy it.");}}/>
    </Card>}
    {tab==="Interactions" && <Card style={{gap:12}}>
      <Text style={Fonts.h3}>Medication and supplement review</Text>
      <Text style={Fonts.body}>{care.unavailable?"History incomplete. Verify every medicine with the clinic.":"Medicines on file · "+(meds.join(", ")||"None recorded")}</Text>
      <Text style={Fonts.body}>Allergies · {pet.allergies.join(", ")||"Unconfirmed"}</Text>
      <Text style={Fonts.body}>Conditions · {pet.conditions.join(", ")||"Unconfirmed"}</Text>
      <Text style={Fonts.small}>Checks selected combinations involving fish oil, glucosamine with chondroitin, calcium, probiotics, milk thistle, melatonin, lysine and St. John’s wort. Brand names, combinations, allergies and other risks can be missed. Entries here are temporary.</Text>
      <TextInput style={field} accessibilityLabel="Other medicines" autoCorrect={false} placeholder="Other medicines or ingredients" value={extra} onChangeText={setExtra} maxLength={300}/>
      <TextInput style={field} accessibilityLabel="Proposed supplement" autoCorrect={false} placeholder="Supplement and ingredients" value={product} onChangeText={setProduct} maxLength={300}/>
      {matches.map(m=><View key={m.name} style={{gap:6}}>
        <Text accessibilityRole="alert" style={Fonts.h3}>Ask before combining</Text>
        <Text style={Fonts.body}>{m.name} · {m.matches.join(", ")}. Ask your vet whether these could interact and what monitoring is needed.</Text>
        <Text accessibilityRole="link" style={{...Fonts.body,color:Colors.teal700}} onPress={()=>void Linking.openURL(m.url).catch(()=>setFeedback("Couldn’t open the reference."))}>VCA veterinary reference ↗</Text>
      </View>)}
      {!!product.trim() && !matches.length && <Text style={Fonts.body}>No matching pair in this limited list. Safety is unknown.</Text>}
      <Text style={Fonts.body}>Show your vet the full labels before adding anything. Keep following your prescribed plan.</Text>
      <PrimaryButton label="Review health history" onPress={()=>router.push("/health-history")}/>
    </Card>}
    {tab==="Labs" && <>
      <Card style={{gap:10}}>
        <Text style={Fonts.h3}>Read a lab report</Text>
        <Text style={Fonts.body}>Use the date, lab, units and reference limits on {pet.name}’s report. Double-check every value. Contact the clinic immediately about any critical result.</Text>
        <Text style={Fonts.small}>Optional PDF import · one pet and date, up to 3 MB. Review the entire file first. Choosing a PDF sends it through Petwell to OpenAI to draft rows. Remove owner identifiers first. Petwell saves results to the timeline only after review.</Text>
        <PrimaryButton variant="outline" label={reading?"Reading report…":"Choose PDF and send for AI review"} disabled={reading||saving||!!values.trim()} onPress={async()=>{
          setReading(true);setLabNotice("");
          try {
            const pdf=await pickPanel();
            if(!pdf)return;
            if(!pdf.startsWith("JVBERi0")||pdf.length>4194304)throw Error("pdf");
            const res=await aiService.labDraft(pet.id,pdf);
            const rows=res.ok && draftRows(res.data?.rows);
            if(!rows){setLabNotice(res.disabledReason||res.error||"Check the original report. No complete numeric panel available. Enter it manually.");return;}
            setLab("");setDate("");setValues(rows);setReviewed(false);setImported(true);
            setLabNotice("Unverified draft. Verify the pet, lab, sample date and every row, including missing or critical results. Correct any errors before saving.");
          } catch { setLabNotice("No report imported. Pick a PDF up to 3 MB or enter results below."); }
          finally {setReading(false);}
        }}/>
        {!!labNotice && <Text accessibilityRole="alert" style={Fonts.body}>{labNotice}</Text>}
        <Text style={Fonts.small}>Sample date · YYYY-MM-DD</Text>
        <TextInput editable={!saving&&!reading} style={field} accessibilityLabel="Sample date" value={date} onChangeText={v=>{setDate(v);setReviewed(false);}} maxLength={10}/>
        {!realDate(date,today) && <Text>Use a valid date through today.</Text>}
        <TextInput editable={!saving&&!reading} style={field} accessibilityLabel="Laboratory" placeholder="Lab or analyzer name" value={lab} onChangeText={v=>{setLab(v);setReviewed(false);}} maxLength={60}/>
        <Text style={Fonts.body}>One test per line, with tabs or vertical bars. Enter numeric results only, up to 20 tests. Leave off the header.</Text>
        <Text style={Fonts.small}>Test | Value | Unit | Low | High</Text>
        <TextInput autoCorrect={false} editable={!saving&&!reading} style={{...field,minHeight:100}} multiline placeholder="Example | 7 | U/L | 3 | 6" accessibilityLabel="Lab values" value={values} onChangeText={v=>{setValues(v);setReviewed(false);}}/>
        {values.trim() && !panel ? <Text accessibilityRole="alert">Check every row. Use five columns with unique tests, decimal points and a lower limit less than the upper limit. No entries saved.</Text> : null}
        {panel?.map(r=>{
          const previous=previousLab(logs,date,lab,r);
          return <View key={r.test}>
            <Text style={Fonts.h3}>{r.test} · {r.value} {r.unit}</Text>
            <Text style={Fonts.body}>{r.flag} · {r.low} to {r.high} {r.unit}</Text>
            {previous && <Text style={Fonts.small}>Previous · {previous.value} {r.unit} on {previous.date} · {previous.value===r.value?"unchanged":r.value>previous.value?"higher":"lower"} by {Math.abs(Number((r.value-previous.value).toFixed(6)))} {r.unit}</Text>}
          </View>;
        })}
        <Text style={Fonts.small}>A range flag alone cannot establish disease or rule it out. Compare only like reports. Ask which changes matter for this pet and when to recheck.</Text>
        {samePanel && <Text style={Fonts.body}>{duplicate?"Already saved.":"A report from this lab and date is on file. Check for overlap before adding."}</Text>}
        {imported && <Pressable accessibilityRole="checkbox" accessibilityState={{checked:reviewed}} style={{paddingVertical:12}} onPress={()=>setReviewed(v=>!v)}><Text style={Fonts.body}>{reviewed?"☑":"☐"} I checked {pet.name}’s original report and every entry.</Text></Pressable>}
        <PrimaryButton label="Save reviewed lab report" disabled={saving||reading||(imported&&!reviewed)||!panel||!realDate(date,today)||!lab.trim()||duplicate} onPress={()=>saveRecord(labTitle,detail,date)}/>
      </Card>
      {logs.filter(e=>e.title===labTitle).slice(0,6).map(e=><Card key={e.id} style={{gap:6}}><Text style={Fonts.h3}>{e.date} · Owner entry</Text><Text style={Fonts.small}>Test | Result | Unit | Low | High | Flag</Text><Text selectable style={Fonts.body}>{e.detail}</Text></Card>)}
    </>}
    {tab==="Visit feedback" && <Card style={{gap:10}}>
      <Text style={Fonts.h3}>Review a clinic reply</Text>
      <Text style={Fonts.body}>Your vet can return this template privately after reviewing the visit summary. Confirm the clinic, pet, visit and instructions directly before saving. This records an unverified note. It never changes medicines or treatment.</Text>
      <Text selectable style={Fonts.small}>{feedbackTemplate(pet)}</Text>
      <TextInput editable={!saving&&!reading} style={{...field,minHeight:140}} accessibilityLabel="Clinic reply" multiline value={reply} onChangeText={setReply} placeholder="Paste the completed response including its first line"/>
      {!!reply && !!replyError && <Text accessibilityRole="alert">{replyError}</Text>}
      {replyDuplicate && <Text>Reply already saved.</Text>}
      <PrimaryButton label={"Confirm and save for "+pet.name} disabled={!!replyError||replyDuplicate||saving} onPress={()=>saveRecord(replyTitle,reply.trim(),today)}/>
      {logs.filter(e=>e.title===replyTitle).slice(0,3).map(e=><Text key={e.id} style={Fonts.body}>{e.date} · Unverified{"\n"}{e.detail}</Text>)}
      <PrimaryButton label="Open vet report" variant="outline" onPress={()=>router.push("/vet-report")}/>
    </Card>}
    <SaveStatus saving={saving} saveError={saveError}/>
    {!!feedback && <Text accessibilityRole="alert" style={Fonts.h3}>{feedback}</Text>}
    </>}
  </FormScrollView>;
}
