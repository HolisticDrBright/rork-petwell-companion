import {useState} from "react";
import {Stack} from "expo-router";
import {Linking, Platform, Pressable,Text,TextInput,View} from "react-native";
import {FormScrollView} from "@/components/FormScrollView";
import {Card,LoadFailed,PrimaryButton} from "@/components/ui";
import {CarePause} from "@/components/CarePause";
import {NoPetSelected} from "@/components/NoPetSelected";
import {SaveStatus} from "@/components/SaveStatus";
import {usePets} from "@/providers/PetProvider";
import {useSaveAction} from "@/hooks/useSaveAction";
import {useCareWarning} from "@/hooks/useCareWarning";
import Colors,{Fonts,Space} from "@/constants/colors";
import {activityTitle,metrics,nutritionLog,nutritionTitle,parseWearable,planSummary,planTitle,resultTitle,supplyDate,supplyTitle,validMeasure} from "@/lib/wellness";
import {refillAlert} from "@/services/notificationsService";
import type {Pet} from "@/types/pet";

const tabs=["Goal","Nutrition","Activity","Refills"];
export default function Wellness(){
  const {selectedPet}=usePets();
  return selectedPet?<Tracker key={selectedPet.id} pet={selectedPet}/>:<NoPetSelected/>;
}
function Tracker({pet}:{pet:Pet}){
  const {timeline,todayIso:today,timelineFailed,timelineLoading,retryTimeline,addLog}=usePets();
  const {runSave,saving,saveError}=useSaveAction();
  const care=useCareWarning();
  const [tab,setTab]=useState("Goal");
  const [fields,setFields]=useState<Record<string,string>>({});
  const [goal,setGoal]=useState(metrics(pet.species)[0]);
  const [status,setStatus]=useState("");
  const [pending,setPending]=useState(false);
  const logs=timeline.filter(e=>e.petId===pet.id).sort((a,b)=>b.date.localeCompare(a.date));
  const plan=planSummary(logs,pet.id,today);
  const v=(key:string)=>fields[key]??"";
  const nutrition=nutritionLog(v("score"),v("meals"),v("treats"),v("target"));
  const supply=supplyDate(today,v("left"),v("daily"),v("lead"));
  const rows=parseWearable(v("csv"),today);
  const same=(title:string,date=today)=>logs.some(e=>e.title===title&&e.date===date);
  const save=(title:string,detail:string,date=today,refId?:string)=>void runSave(async()=>{
    setStatus("");
    await addLog(pet.id,{id:"track-"+Date.now(),petId:pet.id,date,time:new Date().toLocaleTimeString(),
      title,detail,refId,category:title===activityTitle?"activity":title===nutritionTitle?"food":"vet"});
    setStatus("Saved to "+pet.name+"’s timeline.");
    if(title!==activityTitle) setFields(prev=>Object.fromEntries(Object.entries(prev).filter(([key])=>!(
      title===supplyTitle?["item","daily","lead","left"]:title===nutritionTitle?["score","meals","treats","target"]:["targetGoal","observation"]
    ).includes(key))));
  });
  const field=(key:string,label:string,keyboard:"default"|"numeric"|"decimal-pad"="numeric")=><View style={{gap:4}}>
    <Text style={Fonts.small}>{label}</Text>
    <TextInput accessibilityLabel={label} editable={!saving} autoCorrect={false} autoCapitalize="none" keyboardType={keyboard}
      style={{...Fonts.body,padding:12,minHeight:key==="csv"?100:48,backgroundColor:Colors.cream2,borderRadius:12}}
      value={v(key)} onChangeText={s=>{setFields(p=>({...p,[key]:s}));setStatus("");}}
      maxLength={key==="csv"?1800:key==="item"?60:10} multiline={key==="csv"}/>
  </View>;
  const choice=(label:string,on:boolean,select:()=>void)=><Pressable key={label} disabled={saving} accessibilityState={{selected:on}}
    accessibilityRole="button" onPress={select} style={{borderRadius:16,padding:13,backgroundColor:on?Colors.teal800:Colors.cream2}}>
    <Text style={{...Fonts.small,color:on?"white":Colors.ink,fontWeight:"700"}}>{label}</Text></Pressable>;
  const history=(title:string)=>logs.filter(e=>e.title===title).slice(0,7).map(e=><Text style={Fonts.small} key={e.id}>{e.date} · {e.detail}</Text>);
  if(timelineFailed)return <LoadFailed title="Records unavailable" subtitle="Reconnect to see your plan." onRetry={retryTimeline}/>;
  if(timelineLoading)return <Text>Loading records…</Text>;
  if(care.alert)return <CarePause label={care.alert}/>;
  return <FormScrollView keyboardShouldPersistTaps="handled" style={{backgroundColor:Colors.cream}} contentContainerStyle={{gap:14,padding:Space.md,paddingBottom:80}}>
    <Stack.Screen options={{headerShown:true,title:"Daily wellness"}}/>
    <Text style={Fonts.h2}>{pet.name}’s routine</Text>
    <Text style={Fonts.bodySoft}>{pet.breed} · {pet.ageYears > 0 ? pet.ageYears + " years" : "Age unknown"} · {today}</Text>
    <View style={{flexDirection:"row",flexWrap:"wrap",gap:6}}>{tabs.map(t=>choice(t,t===tab,()=>{setTab(t);setStatus("");}))}</View>
    {tab==="Goal" && <Card style={{gap:12}}>
      <Text style={Fonts.h3}>One thing to watch for 30 days</Text>
      <Text style={Fonts.body}>Track {pet.name}’s usual routine. Agree on a comparison number with your vet. Never push activity or change meals to hit a number.</Text>
      {plan && <>
        <Text style={Fonts.h3}>{plan.goal} · {plan.target} a day</Text>
        <Text style={Fonts.body}>{plan.day>30?"Complete":"Day "+plan.day+" of 30"} · {plan.count} days recorded</Text>
        <Text style={Fonts.small}>Days 1–7 · {plan.baseline}</Text>
        {plan.day>7 && <Text style={Fonts.small}>Most recent week after baseline · {plan.last}</Text>}
        {plan.day<=30 && (plan.todayLogged?<Text style={Fonts.body}>Today’s observation saved.</Text>:<>
          {field("observation",plan.goal+" today")}
          <PrimaryButton label="Save today’s observation" disabled={saving||!validMeasure(plan.goal,v("observation"))} onPress={()=>save(resultTitle,plan.goal+" · "+v("observation"),today,plan.plan.id)}/>
        </>)}
      </>}
      {(!plan||plan.day>30) && <>
        {metrics(pet.species).map(m=>choice(m,m===goal,()=>setGoal(m)))}
        {field("targetGoal","Daily comparison number")}
        <PrimaryButton label="Start 30 days" disabled={saving||!validMeasure(goal,v("targetGoal"))} onPress={()=>save(planTitle,goal+" · "+v("targetGoal"))}/>
      </>}
      {history(resultTitle)}
    </Card>}
    {tab==="Nutrition" && <Card style={{gap:12}}>
      <Text style={Fonts.h3}>Body condition & food diary</Text>
      <Text style={Fonts.body}>Use your clinic’s assessment or the species chart. Include all treats and meals. Your vet can set a personal target for {pet.name}.</Text>
      <PrimaryButton variant="outline" label={"Open WSAVA "+pet.species+" chart"} onPress={()=>void Linking.openURL("https://wsava.org/wp-content/uploads/2025/06/WSAVA_BCSCat_BCS"+(pet.species==="cat"?"Cat":"Dog")+"_Nutrition_250612.pdf").catch(()=>setStatus("Couldn’t open the chart."))}/>
      {same(nutritionTitle)?<Text style={Fonts.body}>Today’s nutrition entry saved.</Text>:<>
        {field("score","Body condition from 1 to 9")}{field("meals","Food today in kcal")}{field("treats","Treats today in kcal")}{field("target","Vet’s daily kcal target (optional)")}
        <Text style={Fonts.small}>{nutrition||"Use whole numbers. Enter 0 for no treats."}</Text>
        <PrimaryButton label="Save nutrition entry" disabled={saving||!nutrition} onPress={()=>nutrition&&save(nutritionTitle,nutrition)}/>
      </>}
      {history(nutritionTitle)}
    </Card>}
    {tab==="Activity" && <Card style={{gap:12}}>
      <Text style={Fonts.h3}>Activity & sleep from a pet tracker</Text>
      <Text style={Fonts.body}>Paste up to 31 daily totals from {pet.name}’s tracker. Check each date and save only complete days. No device connection is needed.</Text>
      <Text selectable style={Fonts.small}>date,active_minutes,sleep_minutes{"\n"}{today},45,690</Text>
      {field("csv","Daily totals with header","default")}
      {!!v("csv")&&!rows&&<Text accessibilityRole="alert">Use the header above, unique dates through today and whole minutes totaling up to 1,440 per day.</Text>}
      {rows?.map(row=><View key={row.date} style={{gap:6}}><Text style={Fonts.body}>{row.date} · {row.detail}</Text>
        {same(activityTitle,row.date)?<Text>Already logged. Check the timeline for differences.</Text>:<PrimaryButton variant="outline" label={"Save activity for "+row.date} disabled={saving} onPress={()=>save(activityTitle,row.detail,row.date)}/>}</View>)}
      {history(activityTitle)}
    </Card>}
    {tab==="Refills" && <Card style={{gap:12}}>
      <Text style={Fonts.h3}>Plan a supply check</Text>
      <Text style={Fonts.body}>Use the same units for stock and current daily use. This is a stock estimate only. Verify what remains before reordering and ask your vet about any changes.</Text>
      {field("item","Product name","default")}{field("left","Units left","decimal-pad")}{field("daily","Units already used per day","decimal-pad")}{field("lead","Days ahead to check (0–90)")}
      <Text style={Fonts.small}>{supply?supply.days+" full days left · Check "+supply.date:"Enter daily use above zero. Use up to three decimal places."}</Text>
      <PrimaryButton label="Save supply check" disabled={saving||!supply||!v("item").trim()||logs.some(e=>e.title===supplyTitle&&e.detail===supply?.date+" · "+v("item").trim())}
        onPress={()=>supply&&save(supplyTitle,supply.date+" · "+v("item").trim())}/>
      {Platform.OS==="web" && <Text style={Fonts.small}>Open this page on your phone to set device alerts.</Text>}
      {logs.filter(e=>e.title===supplyTitle).map(e=>{
        const date=e.detail?.split(" · ")[0]??"";
        const due=new Date(date+"T09:00:00");
        const alert=async(enable:boolean)=>{
          setPending(true);
          try{const ok=await refillAlert(e.id,due,enable);setStatus(ok?(enable?"Alert set for "+date+" at 9 am on this device.":"Device alert removed."):"Alert unavailable. Check permissions and date.");}
          catch{setStatus("Couldn’t change the device alert.");}finally{setPending(false);}
        };
        return <View key={e.id} style={{gap:8}}>
          <Text style={Fonts.body}>{e.detail} {date<=today?"· Check stock":""}</Text>
          {Platform.OS!=="web"&&due.getTime()>Date.now()&&<>
            <PrimaryButton label="Set 9 am device alert" disabled={pending} onPress={()=>void alert(true)}/>
            <PrimaryButton variant="outline" label="Cancel device alert" disabled={pending} onPress={()=>void alert(false)}/>
          </>}
        </View>;
      })}
    </Card>}
    <SaveStatus saving={saving} saveError={saveError}/>
    {!!status&&<Text accessibilityRole="alert" style={Fonts.body}>{status}</Text>}
  </FormScrollView>;
}
