import { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { Card, PrimaryButton } from "./ui";
import { UrgentNotice } from "./UrgentNotice";
import { SaveStatus } from "./SaveStatus";
import Colors, { Fonts, type UrgencyKey } from "@/constants/colors";
import { usePets } from "@/providers/PetProvider";
import { useSaveAction } from "@/hooks/useSaveAction";
import { warningSigns } from "@/lib/safetySignals";
import { intervals, checkInTime, observationDetail } from "@/lib/careFollowUp";
import { scheduleCheckIn } from "@/services/notificationsService";

export function CareObservation({title,track,urgency,allowReminder=true}:{title:string;track:string;urgency?:UrgencyKey;allowReminder?:boolean}) {
  const {selectedPet:pet,addLog,todayIso}=usePets();
  const {saving,saveError,runSave}=useSaveAction();
  const [onset,setOnset]=useState("");
  const [goal,setGoal]=useState("");
  const [note,setNote]=useState("");
  const [hours,setHours]=useState(0);
  const [saved,setSaved]=useState<{id:string;due?:string;alert:boolean}>();
  const router=useRouter();
  if(!pet) return null;
  const urgent=warningSigns(onset+". "+note+". "+goal)[0];
  const canSchedule=allowReminder && !urgent && urgency!=="red" && urgency!=="orange";
  if (saved) return <Card style={{gap:10}}>
    <Text accessibilityRole="alert" style={Fonts.h3}>Added to timeline</Text>
    {saved.due && <Text style={Fonts.body}>Check-in saved for {new Date(saved.due).toLocaleString()} in Reminders. {saved.alert?"Device alert scheduled.":"No device alert was scheduled."}</Text>}
    <UrgentNotice label={urgent}/>
    <PrimaryButton label="Open this check-in" onPress={()=>router.push({pathname:"/health-score",params:{petId:pet.id,focus:saved.id}})}/>
    <PrimaryButton label="Prepare vet report" variant="outline" onPress={()=>router.push({pathname:"/vet-report",params:{prepare:"1"}})}/>
  </Card>;
  const field={...Fonts.body,padding:12,borderRadius:12,backgroundColor:Colors.cream2,minHeight:48};
  return <Card style={{gap:12}}>
    <Text style={Fonts.h3}>Track this concern for {pet.name}</Text>
    <Text style={Fonts.body}>{track}</Text>
    <TextInput style={field} editable={!saving} value={onset} onChangeText={setOnset} accessibilityLabel="When did it start?" placeholder="When did it start? (optional)" maxLength={80}/>
    <TextInput style={field} editable={!saving} value={note} onChangeText={setNote} accessibilityLabel="What did you observe?" placeholder="What changed, how often, and when?" multiline maxLength={500}/>
    <UrgentNotice label={urgent}/>
    {canSchedule && <>
      <Text style={Fonts.h3}>One goal for the next check</Text>
      <TextInput style={field} editable={!saving} value={goal} onChangeText={setGoal} accessibilityLabel="Follow-up goal" placeholder="What will you measure or track?" maxLength={160}/>
      <Text style={Fonts.h3}>Set a check-in</Text>
      <Text style={Fonts.small}>Optional reminder to update this note. Follow your vet’s timing and seek care sooner if signs worsen. Device alerts require permission.</Text>
      <View style={{flexDirection:"row",flexWrap:"wrap",gap:6}}>
        {[0,...intervals].map(h=><Pressable key={h} accessibilityRole="button" disabled={saving} accessibilityState={{selected:hours===h}}
          onPress={()=>setHours(h)} style={{padding:12,borderRadius:14,backgroundColor:hours===h?Colors.teal700:Colors.cream2}}>
          <Text style={{...Fonts.body,color:hours===h?"white":Colors.ink}}>{h?h+" hr":"Off"}</Text>
        </Pressable>)}
      </View>
    </>}
    <SaveStatus saving={saving} saveError={saveError}/>
    <PrimaryButton label="Add to timeline" disabled={saving || !note.trim()} onPress={()=>void runSave(async()=>{
      const due=canSchedule?checkInTime(hours):undefined;
      const event=await addLog(pet.id,{petId:pet.id,id:"care-"+Date.now(),date:todayIso,time:new Date().toLocaleTimeString(),
        category:"symptom",title,urgency:urgent?"red":urgency,detail:observationDetail(onset,note,due,canSchedule?goal:"")});
      const alert=due ? await scheduleCheckIn(pet.id,event.id,due).catch(()=>false):false;
      setSaved({id:event.id,due,alert});
    })}/>
  </Card>;
}
