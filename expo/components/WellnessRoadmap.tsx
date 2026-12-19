import { useRouter } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { ChevronRight } from "lucide-react-native";
import Colors, { Fonts, Space } from "@/constants/colors";
import { roadmap, followUpAdvice } from "@/lib/wellnessRoadmap";
import { holdCopy } from "@/lib/integrative/eligibility";
import type { Pet, TimelineEntry } from "@/types/pet";
import { Card } from "./ui";

function Step({title,detail,onPress}:{title:string;detail:string;onPress:()=>void}){
  return <Pressable accessibilityRole="button" onPress={onPress}
    style={({pressed})=>({opacity:pressed?0.7:1,flexDirection:"row",alignItems:"center",gap:8,paddingVertical:12,borderTopColor:Colors.hairline,borderTopWidth:1})}>
    <View style={{flex:1,gap:4}}><Text style={[Fonts.h3,{color:Colors.teal800}]}>{title}</Text>
      <Text style={Fonts.bodySoft}>{detail}</Text></View><ChevronRight color={Colors.teal700} size={18}/>
  </Pressable>;
}

export function WellnessRoadmap({pet,logs,today,hold,review}:{pet:Pet;logs:TimelineEntry[];today:string;hold?:keyof typeof holdCopy;review:()=>void}){
  const router = useRouter();
  const {concern,due,last,meal,goal,activity,medication,supplement,timing} = roadmap(logs,pet.id,today);
  const caution = concern && (["orange","red"].includes(concern.urgency ?? "") || last?.title === "Follow-up · Worse");
  const next = concern && (last || caution) ? followUpAdvice(last?.title.split(" · ")[1] ?? "", concern, last?.detail?.split("Update · ")[1]) : "";
  const latest = (e:TimelineEntry) => e.date + " · " + e.title;
  return <Card style={{gap:Space.xs}}>
    <Text accessibilityRole="header" style={Fonts.h2}>{pet.name}’s wellness roadmap</Text>
    {concern && <Step title={caution ? "Contact your vet" : "Check in on " + concern.title}
      detail={next || (due ? "Next check-in · " + new Date(due.due).toLocaleString() : "Record whether this has changed since " + concern.date + ".")}
      onPress={()=>router.push({pathname:"/health-score",params:{focus:concern.id,petId:pet.id}})}/>}
    {caution ? <Step title="Prepare a vet report" detail="Bring the latest observations and medication list." onPress={()=>router.push("/vet-report")}/> : <>
      <Step title={goal && goal.day <= 30 ? goal.goal + " · day " + goal.day + " of 30" : "Daily routine"}
        detail={goal && goal.day <= 30 ? (goal.todayLogged ? "Logged today. Review progress against your baseline." : "Record today’s observation for your goal.") :
          (activity ? latest(activity) + ". " : "") + "Track " + (pet.species === "cat" ? "voluntary play or grooming." : "walks or play.")}
        onPress={()=>router.push("/wellness")}/>
      <Step title="Meals and nutrition" detail={meal ? latest(meal) + ". Log a meal or mark a food change." : "Log a meal to start a food history."}
        onPress={()=>router.push("/log?type=food")}/>
      <Step title="Medications and supplements"
        detail={[hold && holdCopy[hold],medication && latest(medication),supplement && supplement.id !== medication?.id && latest(supplement),
          "Review your list for possible interactions with your vet."].filter(Boolean).join("\n")}
        onPress={review}/>
      <Step title="Review patterns" detail={timing[0] ? timing[0] + " Timing alone cannot establish a cause." :
        "Compare changes in food and supplements with symptoms you log."} onPress={()=>router.push("/patterns")}/>
    </>}
  </Card>;
}
