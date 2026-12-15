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
import { usePets } from "@/providers/PetProvider";
import Colors, { Fonts, Space } from "@/constants/colors";

export default function CheckIn() {
  const {selectedPet:pet, timeline, todayIso, timelineLoading, timelineFailed, retryTimeline, addLog} = usePets();
  const router = useRouter();
  const {focus, petId}=useLocalSearchParams<{focus?:string;petId?:string}>();
  const [updates,setUpdates]=useState<Record<string,string>>({});
  const {saving, saveError, runSave} = useSaveAction();
  const [limit,setLimit]=useState(8);
  const [choice,setChoice] = useState<string[]>([]);
  const [feedback,setFeedback] = useState("");
  useEffect(()=>{setChoice([]);setFeedback("");setUpdates({});setLimit(8);},[pet?.id]);
  if (!pet) return <NoPetSelected />;
  if (petId && petId!==pet.id) return <View style={{padding:20,gap:12}}><Text style={Fonts.h3}>This check-in belongs to another pet.</Text><PrimaryButton label="Choose the right pet on Home" onPress={()=>router.replace("/(tabs)")} /></View>;
  const photos = timeline.filter(e=>e.imagePath).slice(0,20);
  const pair = choice.map(id=>photos.find(e=>e.id===id)).filter(e=>!!e);
  const weeks=weeklyCounts(timeline,todayIso);
  const pending=pendingCheckIns(timeline);
  const ranks=new Map(pending.map(({item},i)=>[item.id,i]));
  const rank=(id:string)=>id===focus?-1:ranks.get(id)??pending.length;
  const concerns = openConcerns(timeline).sort((a,b)=>rank(a.id)-rank(b.id));
  return <FormScrollView keyboardShouldPersistTaps="handled" style={{backgroundColor:Colors.cream}} contentContainerStyle={{gap:Space.md,padding:Space.md,paddingBottom:60}}>
    <Stack.Screen options={{headerShown:true,title:"Health check-in"}} />
    <Text style={Fonts.h2}>{pet.name}’s check-in</Text>
    <UrgentNotice label={currentWarnings(timeline,todayIso)[0]?.label} />
    {timelineFailed ? <LoadFailed title="Couldn’t load the check-in" subtitle="Try again to see the latest records." onRetry={retryTimeline} /> : timelineLoading ?
      <Text>Loading records…</Text> : <>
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
            setFeedback("Saved " + state.toLowerCase() + " for " + pet.name + ".");
            if (state==="Worse") setFeedback("Saved. Call your veterinarian now about worsening signs. For severe signs, seek emergency care immediately.");
          })}><Text style={Fonts.body}>{state}</Text></Pressable>)}
      </View>
    </Card>})}
    {limit<concerns.length && <PrimaryButton label="Show earlier concerns" variant="outline" onPress={()=>setLimit(n=>n+8)}/>}
    <Card style={{gap:12}}>
      <Text style={Fonts.h3}>Compare photos</Text>
      <Text style={Fonts.bodySoft}>Choose two dated photos of the same area. Check lighting and angle before comparing them.</Text>
      {photos.length<2 ? <PrimaryButton label="Add a photo from Scan" onPress={()=>router.push("/scan")} /> : null}
      <View style={{flexDirection:"row",gap:10}}>{pair.map(item=><View key={item.id} style={{flex:1,gap:5}}>
        <AttachedPhoto imagePath={item.imagePath!} size={118}/><Text style={Fonts.small}>{item.date} · {item.title}</Text>
      </View>)}</View>
      {photos.map(item=><Pressable key={item.id} accessibilityRole="checkbox" accessibilityState={{checked:choice.includes(item.id)}}
        onPress={()=>setChoice(ids=>ids.includes(item.id)?ids.filter(id=>id!==item.id):[...ids.slice(-1),item.id])}
        style={{paddingVertical:12}}><Text style={Fonts.body}>{choice.includes(item.id)?"✓ ":""}{item.date} · {item.title}</Text></Pressable>)}
    </Card>
    <PrimaryButton label="Prepare vet report" onPress={()=>router.push("/vet-report")} />
    <PrimaryButton label="Review allergies and medications" variant="outline" onPress={()=>router.push("/health-history")} />
    </>}
  </FormScrollView>;
}
