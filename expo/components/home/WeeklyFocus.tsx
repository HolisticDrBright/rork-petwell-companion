import React, { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { FOCUS, goals, validGoals, weeklyFocus, type Goal } from "@/lib/wellnessFocus";
import { usePets } from "@/providers/PetProvider";
import { Card, PrimaryButton } from "@/components/ui";
import Colors, { Fonts, Space } from "@/constants/colors";

export function FocusPicker({ selected, onChange, disabled }: {
  selected:Goal[]; onChange:(goals:Goal[])=>void; disabled?:boolean;
}) {
  return <View style={{gap:8}}>
    <Text style={Fonts.small}>Save priorities for this pet on this device. Select any that apply.</Text>
    <View style={{flexDirection:"row", flexWrap:"wrap", gap:8}}>
      {goals.map(g => {
        const active = selected.includes(g);
        return <Pressable key={g} disabled={disabled} accessibilityRole="checkbox" accessibilityLabel={FOCUS[g].label} aria-checked={active} accessibilityState={{checked:active}}
          onPress={()=>onChange(active ? selected.filter(k=>k!==g) : [...selected,g])}
          style={{backgroundColor:active?Colors.teal800:Colors.cream2,paddingHorizontal:12,minHeight:44,justifyContent:"center",borderRadius:12}}>
          <Text style={[Fonts.small,{color:active?"white":Colors.ink}]}>{active?"✓ ":""}{FOCUS[g].label}</Text>
        </Pressable>;
      })}
    </View>
  </View>;
}

export function WeeklyFocus() {
  const {selectedPet:pet,routine,saveRoutine,timeline,todayIso,timelineFailed,timelineLoading} = usePets();
  const router=useRouter();
  const [draft,setDraft]=useState<Goal[]|null>(null);
  const [saving,setSaving]=useState(false);
  const [failed,setFailed]=useState(false);
  if (!pet) return null;
  const selected=validGoals(routine?.goals);
  const weekly=weeklyFocus(pet.id,timeline,todayIso,selected);
  const save=async()=>{
    if (!draft || saving) return;
    setSaving(true);
    setFailed(false);
    try {
      await saveRoutine(previous=>({...previous, goals:validGoals(draft)}));
      setDraft(null);
    } catch { setFailed(true); }
    finally { setSaving(false); }
  };
  const edit=<Pressable disabled={saving} accessibilityRole="button" onPress={()=>{setDraft(selected);setFailed(false)}}
    style={{minHeight:44,justifyContent:"center"}}>
    <Text style={[Fonts.body,{fontWeight:"600",color:Colors.teal800}]}>{selected.length?"Edit goals":"Choose weekly goals for "+pet.name}</Text>
  </Pressable>;
  return <View style={{paddingHorizontal:Space.md}}>
    {!draft && !selected.length ? edit : <Card style={{gap:10}}>
      <Text accessibilityRole="header" style={Fonts.h3}>{pet.name}’s week</Text>
      {draft ? <>
        <FocusPicker selected={draft} onChange={setDraft} disabled={saving}/>
        {failed && <Text accessibilityRole="alert">Couldn’t save your goals. Try again.</Text>}
        <PrimaryButton disabled={saving} label="Save goals" onPress={save}/>
        <PrimaryButton disabled={saving} label="Cancel" variant="ghost" onPress={()=>setDraft(null)}/>
      </> : <>
        <Text style={Fonts.small}>{weekly.labels.join(" · ")}</Text>
        {timelineFailed || timelineLoading ? <Text style={Fonts.body}>{timelineFailed ? "Weekly records unavailable. Retry in the feed." : "Loading this week’s records…"}</Text>
          : <>
            <Text style={Fonts.body}>{weekly.headline}</Text>
            {weekly.changes>0 && <Text style={Fonts.small}>Food or supplement changes logged · {weekly.changes}</Text>}
            {!!weekly.timing.length && <Text style={Fonts.small}>{weekly.timing[0]} · Timing alone cannot establish a cause.</Text>}
            <Text style={Fonts.small}>Ask your vet · {weekly.questions[0]}</Text>
            <PrimaryButton variant="outline" label="Open weekly report" onPress={()=>router.push({pathname:"/care-plan",params:{part:"Weekly report"}})}/>
          </>}
        {edit}
      </>}
    </Card>}
  </View>;
}
