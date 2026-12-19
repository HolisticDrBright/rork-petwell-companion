import {useState} from "react";
import {Pressable,Text,View} from "react-native";
import {Card} from "@/components/ui";
import Colors,{Fonts,Space} from "@/constants/colors";
import {HOUSEHOLD_PLANS,TRIAL_DAYS,priceUSD,planForOwnedPets,alternativeMonthly} from "@/lib/purchases/plans";

export function PlanPreview(){
 const [compare,setCompare]=useState(false);
 const [pets,setPets]=useState(1);
 const suggested=planForOwnedPets(pets);
 return <Card style={{gap:14,marginTop:Space.md}}>
   <Text style={Fonts.h3}>Explore proposed pricing</Text>
   <Text style={Fonts.body}>Proposed {TRIAL_DAYS}-day free trial for eligible new subscribers, then the monthly price shown in USD.</Text>
   <Text style={Fonts.bodySoft}>Preview only. Nothing starts or renews here.</Text>
   <Text style={Fonts.body}>How many pets do you own?</Text>
   <View style={{flexDirection:"row",flexWrap:"wrap",gap:6}}>
     {[1,2,3,4,5].map(n=><Pressable accessibilityRole="radio" accessibilityState={{checked:n===pets}} accessibilityLabel={n===5?"Five or more pets":n+" pets"} key={n} onPress={()=>setPets(n)} style={{backgroundColor:n===pets?Colors.teal700:Colors.cream2,padding:14,borderRadius:14,minWidth:44}}>
       <Text style={{...Fonts.body,color:n===pets?"white":Colors.ink}}>{n===5?"5+":n}</Text></Pressable>)}
   </View>
   {HOUSEHOLD_PLANS.map(plan=><View key={plan.id} style={{padding:12,gap:4,borderRadius:14,backgroundColor:plan===suggested?Colors.teal50:Colors.cream}}>
     <Text style={Fonts.h3}>{plan.label} · {priceUSD(plan.monthly)}/month</Text>
     <Text style={Fonts.small}>{plan.pets===Infinity?"Unlimited pets":plan.pets===1?"One pet":"Up to four pets"}{plan===suggested?" · Fits this household":""}</Text>
   </View>)}
   <Pressable accessibilityRole="button" accessibilityState={{expanded:compare}} onPress={()=>setCompare(v=>!v)} style={{paddingVertical:12}}><Text style={{...Fonts.body,color:Colors.teal700}}>{compare?"Hide comparison":"Compare with pricing per pet"}</Text></Pressable>
   {compare?<Text style={Fonts.body}>At $10 for one pet plus $5 for each extra pet, {pets===1?"one pet":pets+" pets"} would cost {priceUSD(alternativeMonthly(pets))}/month. {pets===5?"Each pet after five adds $5 in this alternative.":""} Which would you prefer?</Text>:null}
   <Text style={Fonts.small}>Shared pets are excluded. A referral code tracks who introduced you and does not unlock a plan or change the price.</Text>
 </Card>;
}
