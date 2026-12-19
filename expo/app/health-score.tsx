import { compareNotes } from "@/lib/ai/photoReport";
import { photoTitle } from "@/lib/careJourney";
import { FormScrollView } from "@/components/FormScrollView";
import { pendingCheckIns } from "@/lib/careFollowUp";
import { cancelCheckIn } from "@/services/notificationsService";
import { warningSigns } from "@/lib/safetySignals";
import { GUIDES } from "@/lib/integrative/pathways";
import { Stack, useRouter, useLocalSearchParams } from "expo-router";
import { TextInput, Text, View, Pressable } from "react-native";
import { useState, useEffect } from "react";
import { AttachedPhoto } from "@/components/AttachedPhoto";
import { Card, PrimaryButton, LoadFailed } from "@/components/ui";
import { NoPetSelected } from "@/components/NoPetSelected";
import { UrgentNotice } from "@/components/UrgentNotice";
import { useSaveAction } from "@/hooks/useSaveAction";
import { currentWarnings } from "@/lib/safetySignals";
import { weeklyCounts, openConcerns, followUpEntry } from "@/lib/checkIn";
import { followUpAdvice, photoArea } from "@/lib/wellnessRoadmap";
import { RetryChecks } from "@/components/CheckSync";
import { usePets } from "@/providers/PetProvider";
import Colors, { Fonts, Space } from "@/constants/colors";

export default function CheckIn() {
  const {selectedPet:pet, timeline, todayIso, timelineLoading, timelineFailed, retryTimeline, addLog} = usePets();
  const router = useRouter();
  const {focus, petId}=useLocalSearchParams<{focus?:string;petId?:string}>();
  const [updates,setUpdates]=useState<Record<string,string>>({});
  const {saving, saveError, runSave} = useSaveAction();
  const [limit,setLimit]=useState(8);
  const [caption,setCaption]=useState("");
  const [choice,setChoice] = useState<string[]>([]);
  const [area,setArea] = useState("");
  const [feedback,setFeedback] = useState("");
  useEffect(()=>{setChoice([]);setArea("");setCaption("");setFeedback("");setUpdates({});setLimit(8);},[pet?.id]);
  if (!pet) return <NoPetSelected />;
  if (petId && petId!==pet.id) return <View style={{padding:20,gap:12}}><Text style={Fonts.h3}>This check-in belongs to another pet.</Text><PrimaryButton label="Choose the right pet on Home" onPress={()=>router.replace("/(tabs)")} /></View>;
  const history = timeline.filter(e=>e.petId===pet.id && e.imagePath).sort((a,b)=>b.date.localeCompare(a.date));
  const areas = [...new Set(history.map(e=>photoArea(e) ?? "Other"))];
  const photos = history.filter(e=>!area || (photoArea(e) ?? "Other")===area).slice(0,40);
  const pair = choice.map(id=>photos.find(e=>e.id===id)).filter(e=>!!e).sort((a,b)=>a.date.localeCompare(b.date) || photos.indexOf(b)-photos.indexOf(a));
  const mismatch = pair.length===2 && photoArea(pair[0]) && photoArea(pair[1]) && photoArea(pair[0])!==photoArea(pair[1]);
  const weeks=weeklyCounts(timeline,todayIso);
  const pending=pendingCheckIns(timeline);
  const ranks=new Map(pending.map(({item},i)=>[item.id,i]));
  const rank=(id:string)=>id===focus?-1:ranks.get(id)??pending.length;
  const concerns = openConcerns(timeline).sort((a,b)=>rank(a.id)-rank(b.id));
  return <FormScrollView keyboardShouldPersistTaps="handled" style={{backgroundColor:Colors.cream}} contentContainerStyle={{gap:Space.md,padding:Space.md,paddingBottom:60}}>
    <Stack.Screen options={{headerShown:true,title:"Health check-in"}} />
    <Text style={Fonts.h2}>{pet.name}’s check-in</Text>
    <RetryChecks petId={pet.id}/>
    <UrgentNotice label={currentWarnings(timeline,todayIso)[0]?.label} />
    {timelineFailed ? <LoadFailed title="Couldn’t load the check-in" subtitle="Try again to see the latest records." onRetry={retryTimeline} /> : timelineLoading ?
      <Text>Loading records…</Text> : <>
    <PrimaryButton label="Care plan and weekly report" variant="outline" onPress={()=>router.push("/care-plan")}/>
    <Card style={{gap:10}}>
      <Text style={Fonts.h3}>This week and last week</Text>
      <Text style={Fonts.small}>Days with entries in the last 7 days and the previous 7. A blank day tells us nothing about symptoms.</Text>
      {!weeks.length ? <Text style={Fonts.body}>Not enough data</Text> : weeks.map(row=>
        <View key={row.label} style={{flexDirection:"row",justifyContent:"space-between"}}>
          <Text style={Fonts.body}>{row.label}</Text><Text style={Fonts.body}>{row.recent} {row.recent===1?"day":"days"} · previously {row.prior}</Text>
        </View>)}
      <PrimaryButton label="Log an observation" onPress={()=>router.push("/log?type=symptom")} />
    </Card>
    <Text style={Fonts.h3}>Follow up</Text>
    {feedback ? <Text accessibilityRole="alert" style={Fonts.body}>{feedback}</Text> : null}
    {saveError ? <Text accessibilityRole="alert">{saveError}</Text> : null}
    {!concerns.length ? <Text style={Fonts.bodySoft}>Symptom notes and scans will appear here.</Text> : null}
    {focus && !concerns.some(e=>e.id===focus) && <Text style={Fonts.body}>That concern is closed or no longer available.</Text>}
    {concerns.slice(0,limit).map(item=>{
      const due=pending.find(r=>r.item.id===item.id)?.due;
      const guide=GUIDES.find(g=>(g.species==="both" || g.species===pet.species) && (item.title==="Care note · "+g.title || item.title.startsWith("Triage: "+g.title+" — ")));
      const last=timeline.find(e=>e.refId===item.id && e.title.startsWith("Follow-up ·"));
      return <Card key={item.id} style={{gap:10}}>
      <Text style={Fonts.small}>{item.date}</Text><Text style={Fonts.h3}>{item.title}</Text>
      {item.detail && <Text style={Fonts.body}>{item.detail.split("\nCheck-in due · ")[0]}</Text>}
      {due && <Text style={Fonts.h3}>Check-in · {new Date(due).toLocaleString()}</Text>}
      {last && <Text style={Fonts.body}>{last.date} · {last.title} {last.detail?.split("\nUpdate · ")[1]}</Text>}
      {last && <Text style={Fonts.h3}>{followUpAdvice(last.title.split(" · ")[1],item,last.detail?.split("\nUpdate · ")[1])}</Text>}
      {guide && <><Text style={Fonts.body}>{guide.track}</Text><Text style={Fonts.small}>{guide.escalate}</Text></>}
      <TextInput multiline maxLength={500} accessibilityLabel={"Progress for "+item.title} value={updates[item.id]??""} style={{...Fonts.body,padding:12,backgroundColor:Colors.cream2,borderRadius:12}} placeholder="What changed? (optional)" onChangeText={s=>setUpdates(prev=>({...prev,[item.id]:s}))}/>
      <UrgentNotice label={warningSigns(updates[item.id]??"")[0]}/>
      <Text style={Fonts.bodySoft}>How is {pet.name} doing? “Resolved” closes this entry and keeps its history.</Text>
      <View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}>
        {(["Better","Same","Worse","Resolved"] as const).map(state=><Pressable key={state} accessibilityRole="button"
          style={{padding:13,backgroundColor:Colors.cream2,borderRadius:14}} disabled={saving}
          onPress={()=>void runSave(async()=>{
            const entry=followUpEntry(item,state,todayIso,updates[item.id]);
            await addLog(pet.id,entry);
            void cancelCheckIn(pet.id,item.id).catch(()=>{});
            setUpdates(prev=>({...prev,[item.id]:""}));
            setFeedback("Saved " + state.toLowerCase() + " for " + pet.name + ". " + followUpAdvice(state,item,updates[item.id]));
          })}><Text style={Fonts.body}>{state}</Text></Pressable>)}
      </View>
    </Card>})}
    {limit<concerns.length && <PrimaryButton label="Show earlier concerns" variant="outline" onPress={()=>setLimit(n=>n+8)}/>}
    <Card style={{gap:12}}>
      <Text style={Fonts.h3}>Compare photos</Text>
      <Text style={Fonts.bodySoft}>Choose two dated photos of the same area. Check lighting and angle before comparing them.</Text>
      {!!areas.length && <View style={{flexDirection:"row", flexWrap:"wrap", gap:6}}>
        {["",...areas].map(a=><Pressable key={a} accessibilityRole="button" accessibilityState={{selected:area===a}}
          disabled={saving} style={{padding:13,borderRadius:16,backgroundColor:area===a?Colors.teal800:Colors.cream2}}
          onPress={()=>{setArea(a);setChoice([]);setCaption("");}}>
          <Text style={{...Fonts.small,color:area===a?"white":Colors.ink}}>{a==="poop"?"Stool":a?a[0].toUpperCase()+a.slice(1):"All"}</Text>
        </Pressable>)}
      </View>}
      {photos.length>=2 && <PrimaryButton label="Compare latest two" variant="outline" disabled={saving} onPress={()=>{setChoice(photos.slice(0,2).map(e=>e.id));setCaption("");}}/>}
      {photos.length<2 ? <PrimaryButton label="Add a photo from Scan" onPress={()=>router.push("/scan")} /> : null}
      <View style={{flexDirection:"row",gap:10}}>{pair.map((item,i)=><View key={item.id} style={{flex:1,gap:5}}>
        <Text style={Fonts.h3}>{pair.length<2?"Selected":pair[0].date===pair[1].date?"Photo "+(i+1):i?"After":"Before"}</Text>
        <AttachedPhoto imagePath={item.imagePath!} size={112} fit="contain"/><Text style={Fonts.small}>{item.date} · {item.time} · {item.title}</Text>
        {!!item.detail && <Text style={Fonts.small}>{item.detail}</Text>}
      </View>)}</View>
      {!!mismatch && <Text accessibilityRole="alert" style={Fonts.body}>These photos show different areas. Choose two of the same area.</Text>}
      {pair.length===2 && !mismatch && <>
        {compareNotes(pair[0],pair[1]).map(row=><Text key={row} style={Fonts.body}>{row}</Text>)}
        <Text style={Fonts.small}>Only matching details confirmed on different dates can be compared automatically. Record the area and what you can see. Appearance alone cannot tell you whether a problem is improving.</Text>
        <TextInput multiline style={{...Fonts.body,padding:12,backgroundColor:Colors.cream2,borderRadius:12}} maxLength={400} accessibilityLabel="Photo comparison note" placeholder="Same area, lighting and angle? What changed?" value={caption} onChangeText={setCaption}/>
        <UrgentNotice label={warningSigns(caption)[0]}/>
        <PrimaryButton label="Save comparison note" disabled={saving||!caption.trim()} onPress={()=>void runSave(async()=>{
          await addLog(pet.id,{id:"pair-"+Date.now(),petId:pet.id,date:todayIso,time:new Date().toLocaleTimeString(),category:"vet",title:photoTitle,
            refId:pair[1].id,urgency:warningSigns(caption).length?"red":undefined,
            detail:[...pair.map(e=>[e.date,e.time,e.title].filter(Boolean).join(" · ")),caption.trim()].join("\n")});
          setChoice([]);setCaption("");setFeedback("Saved photo comparison for "+pet.name+".");
        })}/>
        {!!saveError && <Text accessibilityRole="alert">{saveError}</Text>}
      </>}
      {timeline.filter(e=>e.title===photoTitle).slice(0,3).map(e=><Text key={e.id} style={Fonts.small}>{e.date} · {e.detail}</Text>)}
      {photos.map(item=><Pressable key={item.id} accessibilityRole="checkbox" accessibilityState={{checked:choice.includes(item.id)}}
        disabled={saving} onPress={()=>{setCaption("");setChoice(ids=>ids.includes(item.id)?ids.filter(id=>id!==item.id):[...ids.slice(-1),item.id]);}}
        style={{paddingVertical:12}}><Text style={Fonts.body}>{choice.includes(item.id)?"✓ ":""}{item.date} · {item.title}</Text></Pressable>)}
    </Card>
    <PrimaryButton label="Prepare vet report" onPress={()=>router.push("/vet-report")} />
    <PrimaryButton label="Review allergies and medications" variant="outline" onPress={()=>router.push("/health-history")} />
    </>}
  </FormScrollView>;
}
