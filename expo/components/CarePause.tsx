import { Link } from "expo-router";
import { holdCopy } from "@/lib/integrative/eligibility";
import { Text, ScrollView } from "react-native";
import { Stack } from "expo-router";
import { UrgentNotice } from "./UrgentNotice";
import { Fonts, Space } from "@/constants/colors";

export function CarePause({label,allergy,medication}:{label?:string;allergy?:boolean;medication?:boolean}) {
  return <ScrollView contentContainerStyle={{padding:Space.md,gap:12}}>
    <Stack.Screen options={{headerShown:true,title:"Care review"}}/>
    <UrgentNotice label={label}/>
    {medication?<><Text style={Fonts.h3}>Medication review needed</Text><Text style={Fonts.body}>{holdCopy.medication}</Text></>:allergy?<><Text style={Fonts.h3}>Allergy review needed</Text><Text style={Fonts.body}>Food and product suggestions are paused for this pet. Review the full ingredients and cross-contact risk with your veterinarian before making changes.</Text></>:<><Text style={Fonts.h3}>{label ? "Care suggestions are paused" : "Checking recent records"}</Text>
    <Text style={Fonts.body}>{label ? "A recent concern needs attention. Ask your veterinarian before changing foods or giving supplements." : "We need your recent records to show care suggestions. If they don’t load, check your connection and reopen this screen."}</Text>
  </>}
  {!label && <><Link style={Fonts.h3} href="/care-plan?part=Interactions">Review supplement interactions</Link><Link style={Fonts.h3} href="/health-history">Review health history</Link><Link style={Fonts.h3} href="/protocols">Browse observation guides</Link></>}
  </ScrollView>;
}
