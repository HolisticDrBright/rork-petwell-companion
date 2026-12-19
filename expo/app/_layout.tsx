import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import React, { useEffect } from "react";
import { Platform } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";

import { BackendRequired } from "@/components/BackendRequired";
import { BetaReferral } from "@/components/BetaReferral";
import { CheckSync } from "@/components/CheckSync";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import Colors from "@/constants/colors";
import { isBackendRequiredButMissing } from "@/lib/supabaseConfig";
import { initSentry } from "@/lib/sentry";
import { PetProvider } from "@/providers/PetProvider";
import { initNotificationLinkHandler } from "@/services/notificationsService";
import { SubscriptionProvider } from "@/providers/SubscriptionProvider";

// A shared link contains a bearer credential in its fragment. The viewers
// (a vet-visit package, a Medical ID card) deliberately start without telemetry.
const webPath = Platform.OS === "web" && typeof window !== "undefined" ? window.location?.pathname : undefined;
if (!webPath || !/\/(vet-visit-share|medical-id-share)\/?$/.test(webPath)) initSentry();

SplashScreen.preventAutoHideAsync();

const queryClient = new QueryClient();

function RootLayoutNav() {
  return (
    <Stack
      screenOptions={{
        headerBackTitle: "Back",
        headerStyle: { backgroundColor: Colors.cream },
        headerShadowVisible: false,
        headerTintColor: Colors.teal800,
        headerTitleStyle: { fontWeight: "800", color: Colors.ink },
        contentStyle: { backgroundColor: Colors.cream },
      }}
    >
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="onboarding" options={{ headerShown: false, presentation: "fullScreenModal" }} />
      <Stack.Screen name="add-pet" options={{ title: "Add a pet", presentation: "modal" }} />
      <Stack.Screen name="ask-flow" options={{ headerShown: false, presentation: "card" }} />
      <Stack.Screen name="triage-result" options={{ headerShown: false, presentation: "card" }} />
      <Stack.Screen name="log" options={{ title: "Add a log", presentation: "modal" }} />
      <Stack.Screen name="scan-flow" options={{ title: "Scan", presentation: "card" }} />
      <Stack.Screen name="scan-result" options={{ headerShown: false, presentation: "card" }} />
      <Stack.Screen name="food-scan" options={{ title: "Food Intelligence", presentation: "card" }} />
      <Stack.Screen name="food-result" options={{ headerShown: false, presentation: "card" }} />
      <Stack.Screen name="food-trust" options={{ title: "How we score food", presentation: "card" }} />
      <Stack.Screen name="vet-report" options={{ title: "Vet-ready summary", presentation: "modal" }} />
      <Stack.Screen name="vet-visit-share" options={{ title: "Petwell vet visit", presentation: "card" }} />
      <Stack.Screen name="medical-id" options={{ title: "Medical ID", presentation: "card" }} />
      <Stack.Screen name="medical-id-share" options={{ title: "Petwell Medical ID", presentation: "card" }} />
      <Stack.Screen name="ai-assistant" options={{ title: "Pet assistant", presentation: "card" }} />
      <Stack.Screen name="reminders" options={{ title: "Reminders", presentation: "card" }} />
      <Stack.Screen name="tools" options={{ title: "Tools", presentation: "card" }} />
      <Stack.Screen name="care-schedules" options={{ title: "Recurring schedules", presentation: "card" }} />
      <Stack.Screen name="record-import" options={{ title: "Import vet document", presentation: "card" }} />
      <Stack.Screen name="export-pet" options={{ title: "Export pet records", presentation: "card" }} />
      <Stack.Screen name="care-circle" options={{ title: "Care Circle", presentation: "card" }} />
      <Stack.Screen name="telehealth" options={{ title: "Vet telehealth", presentation: "card" }} />
      <Stack.Screen name="join-circle" options={{ title: "Shared with me", presentation: "card" }} />
      <Stack.Screen name="shared-pet/[id]" options={{ title: "Shared pet", presentation: "card" }} />
      <Stack.Screen name="premium" options={{ headerShown: false, presentation: "modal" }} />
      <Stack.Screen name="settings" options={{ title: "Settings & privacy", presentation: "card" }} />
      <Stack.Screen name="account" options={{ title: "Account", presentation: "card" }} />
      <Stack.Screen name="reset-password" options={{ title: "Reset password", presentation: "card" }} />
      <Stack.Screen name="privacy-policy" options={{ title: "Privacy Policy", presentation: "card" }} />
      <Stack.Screen name="terms" options={{ title: "Terms of Use", presentation: "card" }} />
      <Stack.Screen name="devices" options={{ title: "Connected devices", presentation: "card" }} />
      <Stack.Screen name="health-score" options={{ headerShown: false, presentation: "card" }} />
      <Stack.Screen name="patterns" options={{ headerShown: false, presentation: "card" }} />
      <Stack.Screen name="protocols" options={{ headerShown: false, presentation: "card" }} />
      <Stack.Screen name="protocol-detail" options={{ headerShown: false, presentation: "card" }} />
      <Stack.Screen name="meal-planner" options={{ headerShown: false, presentation: "card" }} />
      <Stack.Screen name="treat-audit" options={{ headerShown: false, presentation: "card" }} />
      <Stack.Screen name="environment" options={{ headerShown: false, presentation: "card" }} />
      <Stack.Screen name="programs" options={{ headerShown: false, presentation: "card" }} />
      <Stack.Screen name="program-detail" options={{ headerShown: false, presentation: "card" }} />
      <Stack.Screen name="marketplace" options={{ headerShown: false, presentation: "card" }} />
      <Stack.Screen name="toxins" options={{ title: "Is it toxic?", presentation: "card" }} />
      <Stack.Screen name="toxin-detail" options={{ title: "Toxin", presentation: "card" }} />
      <Stack.Screen name="admin" options={{ title: "Admin", presentation: "card" }} />
      <Stack.Screen name="admin-symptom-kb" options={{ title: "Symptom KB review", presentation: "card" }} />
      <Stack.Screen name="admin-kb-edit" options={{ title: "Edit entry", presentation: "modal" }} />
      <Stack.Screen name="admin-creators" options={{ title: "Creator payouts", presentation: "card" }} />
    </Stack>
  );
}

export default function RootLayout() {
  useEffect(() => {
    SplashScreen.hideAsync();
    // Recall alerts carry the FDA notice URL — open it when the user taps one.
    return initNotificationLinkHandler();
  }, []);

  // Production builds must not silently fall back to demo/local data when the
  // backend isn't configured — show a clear blocking state instead.
  if (isBackendRequiredButMissing) {
    return (
      <GestureHandlerRootView style={{ flex: 1 }}>
        <StatusBar style="dark" />
        <BackendRequired />
      </GestureHandlerRootView>
    );
  }

  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <PetProvider>
          <SubscriptionProvider>
            <GestureHandlerRootView style={{ flex: 1 }}>
              <StatusBar style="dark" />
              <RootLayoutNav />
              <BetaReferral />
              <CheckSync />
            </GestureHandlerRootView>
          </SubscriptionProvider>
        </PetProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
