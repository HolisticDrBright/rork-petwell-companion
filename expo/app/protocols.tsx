import { FormScrollView } from "@/components/FormScrollView";
import { OBSERVATION_GUIDES } from "@/lib/integrative/pathways";
import { eligibleSpecies } from "@/lib/integrative/eligibility";
import { Stack, useRouter } from "expo-router";
import { ChevronRight, Leaf } from "lucide-react-native";
import React, { useState } from "react";
import { TextInput, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { Card } from "@/components/ui";
import { NoPetSelected } from "@/components/NoPetSelected";
import { EvidenceBadge, InfoNote, ScreenHeader } from "@/components/integrative";
import Colors, { Fonts, Radius, Space } from "@/constants/colors";
import { conditionForPet, PROTOCOL_ORDER } from "@/lib/integrative/conditions";
import { getSystem } from "@/lib/integrative/catalog";
import { usePets } from "@/providers/PetProvider";

export default function ProtocolsScreen() {
  const router = useRouter();
  const { selectedPet } = usePets();
  const [query,setQuery]=useState("");
  const [group,setGroup]=useState("All");
  if (!selectedPet) return <NoPetSelected />;
  const match=(s:string)=>s.toLowerCase().includes(query.trim().toLowerCase());
  const list=OBSERVATION_GUIDES.filter(g=>eligibleSpecies(g,selectedPet.species));
  const topics=["All",...new Set(list.map(g=>g.group)),"Nutrition & support"];
  const guides=list.filter(g=>(group==="All" || g.group===group) && match([g.title,g.group,g.track,g.question].join(" ")));
  const ordered=PROTOCOL_ORDER.map(id=>conditionForPet(id,selectedPet.species)).filter(c=>!!c).filter(c=>(group==="All"||group==="Nutrition & support") && match(c.title+" "+c.whoFor));

  return (
    <View style={styles.container}>
      <Stack.Screen options={{ headerShown: false }} />
      <ScreenHeader title="Natural support library" subtitle={"Observation and support for "+selectedPet.name} />
      <FormScrollView contentContainerStyle={{ padding: Space.md, paddingBottom: 50 }} showsVerticalScrollIndicator={false}>
        <InfoNote>Use these guides to describe changes and prepare for a vet visit. They are educational and awaiting veterinary review. Seek emergency care now for severe signs, trouble breathing or straining without urine.</InfoNote>
        <TextInput accessibilityLabel="Search care guides" placeholder="Search ears, paws, appetite…" style={{...Fonts.body,backgroundColor:"white",padding:14,marginVertical:12,borderRadius:14}} value={query} onChangeText={setQuery}/>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled">{topics.map(t=><Pressable key={t} accessibilityRole="button" accessibilityState={{selected:group===t}} style={{padding:12,marginRight:6,borderRadius:16,backgroundColor:group===t?Colors.teal700:Colors.cream2}} onPress={()=>setGroup(t)}><Text style={{...Fonts.body,color:group===t?"white":Colors.ink}}>{t}</Text></Pressable>)}</ScrollView>
        <Text style={{...Fonts.h3,marginVertical:12}}>{guides.length+ordered.length} matching topics</Text>
        {guides.map(g=><Pressable key={g.id} accessibilityRole="button" accessibilityLabel={g.title} onPress={()=>router.push({pathname:"/protocol-detail",params:{id:g.id}})}>
          <Card style={styles.row}><View style={{flex:1,gap:4}}><Text style={styles.sub}>{g.group} · {g.species==="both"?"Dogs and cats":g.species==="cat"?"Cats":"Dogs"}</Text><Text style={Fonts.h3}>{g.title}</Text><Text style={styles.who}>{g.track}</Text></View><ChevronRight size={18} color={Colors.teal700}/></Card>
        </Pressable>)}
        {!!ordered.length && <Text style={Fonts.h3}>Nutrition &amp; support</Text>}
        {!guides.length && !ordered.length && <Text style={Fonts.body}>Try another term or choose All. Ask your veterinarian about signs you can’t find here.</Text>}
        <View style={{ height: Space.md }} />
        {ordered.map((c) => {
          const system = getSystem(c.system);
          return (
            <Pressable
              key={c.id}
              onPress={() => router.push({ pathname: "/protocol-detail", params: { id: c.id } })}
              accessibilityRole="button"
              accessibilityLabel={c.title}
              style={({ pressed }) => [pressed && { opacity: 0.9, transform: [{ scale: 0.995 }] }]}
            >
              <Card style={styles.row}>
                <View style={styles.iconWrap}>
                  <Leaf size={18} color={Colors.teal700} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={Fonts.h3}>{c.title}</Text>
                  <Text style={styles.sub}>{system.label}</Text>
                  {c.whoFor ? (
                    <Text style={styles.who} numberOfLines={2}>
                      {c.whoFor}
                    </Text>
                  ) : null}
                  {c.evidence ? (
                    <View style={{ marginTop: 8 }}>
                      <EvidenceBadge grade={c.evidence} long />
                    </View>
                  ) : null}
                </View>
                <ChevronRight size={20} color={Colors.inkFaint} />
              </Card>
            </Pressable>
          );
        })}
      </FormScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.cream },
  row: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: Space.sm },
  iconWrap: { width: 40, height: 40, borderRadius: 20, backgroundColor: Colors.teal50, alignItems: "center", justifyContent: "center" },
  sub: { ...Fonts.small, color: Colors.teal700, marginTop: 1 },
  who: { ...Fonts.small, color: Colors.inkSoft, marginTop: 4, lineHeight: 18 },
  pillRow: { borderRadius: Radius.pill },
});
