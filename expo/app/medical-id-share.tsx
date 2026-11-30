import { useQuery } from "@tanstack/react-query";
import { Stack } from "expo-router";
import { useState } from "react";
import { Platform, ScrollView, Text } from "react-native";

import { EmergencyContacts } from "@/components/EmergencyContacts";
import { MedicalIdCardView } from "@/components/MedicalIdCardView";
import { Card, PrimaryButton } from "@/components/ui";
import Colors, { Fonts, Space } from "@/constants/colors";
import { clockTime } from "@/lib/medicalId";
import { medicalIdService } from "@/services/medicalIdService";

/**
 * A Medical ID opened from a share link or a scanned code, by someone who is
 * not signed in and may never have heard of Petwell: a vet, a neighbour, a
 * stranger who found the pet.
 *
 * The token is read from the URL fragment, which the browser does not send to
 * the server, and this route starts without telemetry (see app/_layout.tsx).
 *
 * The card is fetched again every 30 seconds. Three answers are kept apart,
 * because the reader may be standing in a car park with one bar of signal:
 *  - the server says there is no such link: the card goes blank, at once, even
 *    on a screen that was already showing it. That is the owner turning it off.
 *  - the server cannot be reached and nothing was loaded: say so and offer to
 *    try again. A dead connection must never read as a dead link.
 *  - the server cannot be reached but a card is on screen: keep it, and say
 *    when it was loaded.
 */
export default function MedicalIdShareScreen() {
  const [token] = useState(() => (Platform.OS === "web" && typeof window !== "undefined" ? window.location.hash.slice(1) : ""));
  const { data, isError, isFetching, dataUpdatedAt, refetch } = useQuery({
    queryKey: ["medical-id-shared", token],
    queryFn: () => medicalIdService.openShared(token),
    enabled: !!token,
    gcTime: 0,
    retry: false,
    refetchInterval: 30_000,
  });
  const turnedOff = !token || data === null;

  return (
    <ScrollView style={{ backgroundColor: Colors.cream }} contentContainerStyle={{ padding: Space.md, gap: Space.md }}>
      <Stack.Screen options={{ title: "Petwell Medical ID", headerBackVisible: false }} />
      {turnedOff ? (
        <Card>
          <Text style={Fonts.body}>This link isn’t valid, or the owner has turned it off.</Text>
        </Card>
      ) : data ? (
        <>
          <Text style={Fonts.small} accessibilityRole={isError ? "alert" : undefined}>
            {isError
              ? `Couldn’t refresh just now. This is ${data.pet.name}’s card as it was at ${clockTime(new Date(dataUpdatedAt))}.`
              : `Shared by ${data.pet.name}’s owner through Petwell. This is the card as it is now.`}
          </Text>
          <MedicalIdCardView card={data} />
          <Card style={{ gap: Space.sm }}>
            <Text style={Fonts.h3}>If this is an emergency</Text>
            <Text style={Fonts.bodySoft}>Call a vet or an emergency clinic now. This card is information from the owner, not veterinary advice.</Text>
            <EmergencyContacts showCallToAction={false} />
          </Card>
        </>
      ) : isError ? (
        <Card style={{ gap: Space.sm }}>
          <Text style={Fonts.body} accessibilityRole="alert">Couldn’t load this card. Check your connection and try again.</Text>
          <PrimaryButton label={isFetching ? "Trying…" : "Try again"} variant="outline" disabled={isFetching} onPress={() => { void refetch(); }} />
        </Card>
      ) : (
        <Text style={Fonts.body}>Loading the Medical ID…</Text>
      )}
    </ScrollView>
  );
}
