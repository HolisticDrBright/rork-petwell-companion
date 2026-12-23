import { METRIC_ERROR, METRIC_HINT, profileMetrics } from "@/lib/petValidation";
import { scheduleKey, careScheduleService } from "@/services/careScheduleService";
import { Stack } from "expo-router";
import { Text, TextInput, View, Pressable } from "react-native";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FormScrollView } from "@/components/FormScrollView";
import { NoPetSelected } from "@/components/NoPetSelected";
import { Card, PrimaryButton } from "@/components/ui";
import { usePets } from "@/providers/PetProvider";
import { useSaveAction } from "@/hooks/useSaveAction";
import { supabase } from "@/lib/supabase";
import { petsService } from "@/services/petsService";
import Colors, { Fonts, Space } from "@/constants/colors";

export default function HistoryScreen() {
  const {selectedPet,mode}=usePets();
  return selectedPet ? <History key={selectedPet.id} pet={selectedPet} remote={mode==="remote"}/> : <NoPetSelected/>;
}
function History({pet,remote}:{pet:import("@/types/pet").Pet;remote:boolean}) {
  const query=useQueryClient();
  const [age,setAge]=useState(pet.ageYears > 0 ? String(pet.ageYears) : "");
  const [weight,setWeight]=useState(pet.weightLb > 0 ? String(pet.weightLb) : "");
  const metrics=profileMetrics(age,weight);
  const measurements=useSaveAction();
  const [confirmed,setConfirmed]=useState(false);
  const saveMeasurements=()=>measurements.runSave(async()=>{
    if (!metrics.valid) return;
    await petsService.updatePet(pet.id,{ageYears:metrics.ageYears ?? 0, weightLb:metrics.weightLb ?? 0});
    await Promise.all([query.invalidateQueries({queryKey:["pets"]}),query.invalidateQueries({queryKey:["medical-id",pet.id]})]);
    setConfirmed(true);
  });
  const [sex,setSex]=useState(pet.sex);
  const [allergies,setAllergies]=useState("");
  const [meds,setMeds]=useState("");
  const [notice,setNotice]=useState("");
  const {saving,runSave,saveError}=useSaveAction();
  const schedules=useQuery({queryKey:[...scheduleKey(pet.id),"rules"],queryFn:()=>careScheduleService.list(pet.id),enabled:remote});
  const list=useQuery({queryKey:["review-medications",pet.id],queryFn:()=>petsService.getMedications(pet.id),enabled:remote});
  function save(){setNotice("");void runSave(async()=>{
    const {error}=await supabase.rpc("confirm_pet_history",{p_pet_id:pet.id,p_sex:sex,
      p_allergies:allergies.split(/[,\n]/).map(s=>s.trim()).filter(Boolean),p_medications:meds.split("\n").map(s=>s.trim()).filter(Boolean)});
    if(error) throw error;
    await Promise.all([query.invalidateQueries({queryKey:["pets"]}),query.invalidateQueries({queryKey:["review-medications",pet.id]}),query.invalidateQueries({queryKey:["medical-id",pet.id]})]);
    setAllergies("");setMeds("");setNotice("Saved for "+pet.name+".");
  })}
  const style={...Fonts.body,backgroundColor:Colors.cream2,padding:14,borderRadius:12};
  return <FormScrollView style={{backgroundColor:Colors.cream}} contentContainerStyle={{padding:Space.md,gap:14,paddingBottom:80}}>
    <Stack.Screen options={{title:"Health history"}}/>
    <Text style={Fonts.h2}>{pet.name}’s history</Text>
    <Card style={{gap:8}}>
      <Text style={Fonts.h3}>Review your records</Text>
      <Text style={Fonts.body}>Earlier notes · {pet.conditions.join(", ")||"No entries"}</Text>
      <Text style={Fonts.body}>Allergies · {pet.allergies.join(", ")||"Unconfirmed"}</Text>
      <Text style={Fonts.body}>Medications · {remote ? list.isError?"Unavailable":list.isPending?"Loading…":list.data.map(m=>m.name).join(", ")||"Unconfirmed":pet.medications?.join(", ")||"Unconfirmed"}</Text>
      {remote && <Text style={Fonts.body}>Active medication schedules · {schedules.isError?"Unavailable":schedules.isPending?"Loading…":schedules.data.filter(s=>s.active && s.kind==="med").map(s=>s.title).join(", ") || "None listed"}</Text>}
      <Text style={Fonts.small}>If an allergy or medication is only in earlier notes, add it below. Earlier notes are preserved. Check the list with your vet.</Text>
    </Card>
    {remote ? <>
      <Card style={{gap:8}}>
        <Text style={Fonts.h3}>Measurements</Text>
        <Text style={Fonts.small}>{METRIC_HINT}</Text>
        <Text style={Fonts.body}>Age (years)</Text>
        <TextInput keyboardType="decimal-pad" editable={!measurements.saving} accessibilityLabel="Age (years)" placeholder="Unknown" style={style} value={age} onChangeText={v=>{setAge(v);setConfirmed(false)}}/>
        <Text style={Fonts.body}>Weight (lb)</Text>
        <TextInput keyboardType="decimal-pad" editable={!measurements.saving} accessibilityLabel="Weight (lb)" placeholder="Unknown" style={style} value={weight} onChangeText={v=>{setWeight(v);setConfirmed(false)}}/>
        {!metrics.valid && <Text accessibilityRole="alert">{METRIC_ERROR}</Text>}
        <PrimaryButton disabled={!metrics.valid || measurements.saving} label="Save measurements" onPress={saveMeasurements}/>
        {(confirmed || measurements.saveError) && <Text accessibilityRole="alert">{measurements.saveError || "Measurements saved."}</Text>}
      </Card>
      <Text style={Fonts.h3}>Sex</Text>
      <View style={{flexDirection:"row",gap:6}}>{(["unknown","female","male"] as const).map(v=>
        <Pressable key={v} disabled={saving} accessibilityRole="radio" accessibilityState={{checked:sex===v}} style={{padding:12,borderRadius:12,backgroundColor:v===sex?Colors.teal700:Colors.cream2}} onPress={()=>setSex(v)}>
          <Text style={{color:v===sex?"white":Colors.ink}}>{v}</Text></Pressable>)}</View>
      <Text style={Fonts.body}>Add allergies, separated by commas</Text>
      <TextInput editable={!saving} accessibilityLabel="Add allergies" style={style} value={allergies} onChangeText={setAllergies}/>
      <Text style={Fonts.body}>Add current medications, one per line</Text>
      <TextInput editable={!saving} accessibilityLabel="Add medications" multiline style={style} value={meds} onChangeText={setMeds}/>
      <PrimaryButton disabled={saving} label={"Save for "+pet.name} onPress={save}/>
      {notice||saveError?<Text accessibilityRole="alert">{saveError||notice}</Text>:null}
    </>:<Text>Sign in to update your cloud records.</Text>}
  </FormScrollView>;
}
