import React, { useState } from "react";
import { Linking, Modal, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Phone } from "lucide-react-native";
import Colors, { Fonts, Space } from "@/constants/colors";
import { EMERGENCY_VET_SEARCH_URL } from "@/lib/toxins/contacts";
import { EmergencyContacts } from "./EmergencyContacts";
import { PrimaryButton } from "./ui";

/** Bundled numbers work without a session, a selected pet or a network request. */
export function EmergencyHelp() {
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const [mapsFailed, setMapsFailed] = useState(false);
  return <>
    <Pressable accessibilityRole="button" accessibilityLabel="Emergency help"
      style={{minHeight:44, paddingHorizontal:12, flexDirection:"row", alignItems:"center", justifyContent:"center", gap:7}}
      onPress={() => { setMapsFailed(false); setOpen(true); }}>
      <Phone size={17} color={Colors.coral600} />
      <Text style={[Fonts.small,{fontWeight:"700",color:Colors.ink}]}>Emergency help</Text>
    </Pressable>
    <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
      <View style={{flex:1, backgroundColor:Colors.cream, paddingTop:insets.top + 8}}>
        <PrimaryButton variant="ghost" label="Close emergency help" onPress={() => setOpen(false)} />
        <ScrollView contentContainerStyle={{padding:Space.md,gap:Space.md,paddingBottom:insets.bottom+30}}>
          <Text accessibilityRole="header" style={Fonts.h2}>Emergency help</Text>
          <Text style={Fonts.body}>For an emergency, contact the nearest emergency veterinarian now. If you can’t connect, go directly to the clinic.</Text>
          <PrimaryButton label="Find an emergency vet · opens Maps" variant="outline"
            onPress={() => Linking.openURL(EMERGENCY_VET_SEARCH_URL).catch(() => setMapsFailed(true))} />
          <Text style={Fonts.small}>{mapsFailed ? "Maps couldn’t open. " : ""}Maps requires a connection. The US phone numbers below are stored on this device.</Text>
          <Text accessibilityRole="header" style={Fonts.h3}>Animal poison control</Text>
          <EmergencyContacts />
        </ScrollView>
      </View>
    </Modal>
  </>;
}
