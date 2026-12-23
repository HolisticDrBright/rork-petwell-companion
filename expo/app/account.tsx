import { EmergencyHelp } from "@/components/EmergencyHelp";
import * as Linking from "expo-linking";
import { requestPasswordReset } from "@/lib/authRecovery";
import { Link, Stack, useLocalSearchParams, useRouter } from "expo-router";
import { Check, LogOut, Mail, ShieldCheck } from "lucide-react-native";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { CreatorCodeField, useCreatorCodeEntry } from "@/components/CreatorCode";
import { FormScrollView } from "@/components/FormScrollView";
import { Card, PrimaryButton } from "@/components/ui";
import Colors, { Fonts, Radius, Space } from "@/constants/colors";
import { usePets } from "@/providers/PetProvider";
import { resendSignupConfirmation } from "@/lib/backend";
import { exportJson } from "@/lib/report/export";
import { singleReferral } from "@/lib/referralLink";
import { installationReferral } from "@/services/installReferral";
import { creatorCodeService } from "@/services/creatorCodeService";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function AccountScreen() {
  const router = useRouter();
  const { authEmail, isAuthenticated, canUseAuth, signUp, signIn, signOut, hasDeviceData, deviceData } = usePets();

  const ref = singleReferral(useLocalSearchParams<{ ref?: string | string[] }>().ref);
  const [mode, setMode] = useState<"signup" | "signin" | "reset">(ref ? "signup" : "signin");
  const [email, setEmail] = useState<string>("");
  const [password, setPassword] = useState<string>("");
  const [busy, setBusy] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [confirmationEmail, setConfirmationEmail] = useState<string | null>(null);
  // Optional, and only on "Create account": the code of the creator or rescue who sent this person.
  const creatorCode = useCreatorCodeEntry();
  const confirmCreatorCode = creatorCode.confirm;
  const changeCreatorCode = creatorCode.change;
  const edited = useRef(false);
  const submitting = useRef(false);
  const [source, setSource] = useState<string | null>(null);
  useEffect(() => {
    if (isAuthenticated || !canUseAuth || edited.current) return;
    let cancelled = false;
    void (async () => {
      const code = ref ?? await installationReferral();
      if (!code || cancelled || edited.current || submitting.current) return;
      const check = await creatorCodeService.check(code);
      if (!check.valid || check.code !== code || cancelled || edited.current || submitting.current) return;
      changeCreatorCode(code);
      setSource(check.name);
      setMode(previous => previous === "reset" ? previous : "signup");
    })().catch(() => { /* An unavailable referral must never block ordinary signup. */ });
    return () => { cancelled = true; };
  }, [ref, isAuthenticated, canUseAuth, changeCreatorCode]);

  const emailValid = EMAIL_RE.test(email.trim());
  const passwordValid = mode === "reset" || password.length >= (mode === "signup" ? 8 : 6);
  const canSubmit = emailValid && passwordValid && !busy;
  const showConfirmation = mode !== "reset" && confirmationEmail === email.trim().toLowerCase();

  const changeMode = (nextMode: typeof mode) => {
    if (nextMode === mode) return;
    if (nextMode !== "signup") edited.current = true;
    setMode(nextMode);
    setPassword("");
    setError(null);
    setInfo(null);
  };

  const submit = useCallback(async () => {
    if (!canSubmit) return;
    submitting.current = true;
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      if (mode === "reset") {
        await requestPasswordReset(email, Linking.createURL("reset-password"));
        setInfo("If this email has an account, you will receive a reset link. Open it on this device.");
        return;
      }
      let referredBy: string | null = null;
      if (mode === "signup") {
        // A mistyped code is caught here, before the account exists. The box says what is wrong.
        const checked = await confirmCreatorCode();
        if (!checked.proceed) return;
        referredBy = checked.code;
      }
      const res = mode === "signup" ? await signUp(email, password, Linking.createURL("account"), referredBy) : await signIn(email, password);
      if (res.needsConfirmation) setConfirmationEmail(email.trim().toLowerCase());
      if (!res.ok) { setError(res.error ?? "Something went wrong."); return; }
      edited.current = true;
      void installationReferral(true);
      if (res.needsConfirmation) {
        setPassword("");
        return;
      }
      setPassword("");
      router.replace("/");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Account services are unavailable. Please try again.");
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }, [canSubmit, mode, email, password, signUp, signIn, router, confirmCreatorCode]);

  const resendConfirmation = async () => {
    if (!showConfirmation || !emailValid || busy) return;
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      await resendSignupConfirmation(email, Linking.createURL("account"));
      setInfo("If this address is awaiting confirmation, Petwell will send another email.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn’t resend the confirmation email.");
    } finally {
      setBusy(false);
    }
  };

  const doSignOut = useCallback(async () => {
    setBusy(true);
    try { await signOut(); router.replace("/"); }
    catch { setError("Could not sign out. Please try again."); }
    finally { setBusy(false); }
  }, [signOut, router]);

  const headerNote = useMemo(
    () =>
      mode === "signup"
        ? "Create an account to back up your pets and sync across devices. Existing device-only data stays on this device; it is not automatically uploaded."
        : mode === "reset" ? "Enter your email to request a password reset." : "Welcome back — sign in to access your pets on this device.",
    [mode],
  );

  return (
    <FormScrollView
      style={styles.container}
      contentContainerStyle={{ padding: Space.md, paddingBottom: 50 }}
      showsVerticalScrollIndicator={false}
    >
      <Stack.Screen options={{ title: "Account" }} />
      <EmergencyHelp />
      {hasDeviceData ? <Card style={{ gap: 8, marginBottom: Space.md }}>
        <Text style={Fonts.h3}>Device-only records found</Text>
        <Text style={styles.body}>These records are still on this device and have not been uploaded to your account. Export a copy before clearing device data.</Text>
        <PrimaryButton label="Export device records" variant="outline" onPress={async () => {
          try {
            const method = await exportJson({ app: "Petwell", exportedAt: new Date().toISOString(), data: deviceData }, "petwell-device-records.json");
            if (method === "none") throw new Error("Export failed.");
          }
          catch { setError("Could not export device records. Please try again."); }
        }} />
      </Card> : null}

      {!canUseAuth ? (
        <Card style={{ gap: 8 }}>
          <Text style={Fonts.h3}>Accounts are offline right now</Text>
          <Text style={styles.body}>
            The app is running in local mode (no backend configured), so your data is stored privately on this device.
            Connect a backend to create an account and sync across devices.
          </Text>
        </Card>
      ) : isAuthenticated ? (
        <>
          <Card style={{ gap: 12 }}>
            <View style={styles.signedInRow}>
              <View style={styles.avatar}>
                <ShieldCheck size={22} color={Colors.teal700} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={Fonts.tiny}>SIGNED IN</Text>
                <Text style={styles.email}>{authEmail}</Text>
              </View>
            </View>
            <Text style={styles.body}>
              Saved account records are private to your account and available when you sign in on another device.
            </Text>
          </Card>
          {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
          <Pressable
            onPress={doSignOut}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel="Sign out"
            style={({ pressed }) => [styles.signOut, pressed && { opacity: 0.8 }]}
          >
            <LogOut size={18} color={Colors.red600} />
            <Text style={styles.signOutText}>Sign out</Text>
          </Pressable>
          <Text style={styles.note}>
            Signing out keeps your account data safe in the cloud and returns this device to the sign-in screen.
          </Text>
        </>
      ) : (
        <>
          {/* Mode toggle */}
          <View style={styles.toggle}>
            <Pressable
              onPress={() => changeMode("signup")}
              disabled={busy}
              style={[styles.toggleBtn, mode === "signup" && styles.toggleActive]}
              accessibilityRole="button"
              accessibilityState={{ selected: mode === "signup" }}
            >
              <Text style={[styles.toggleText, mode === "signup" && styles.toggleTextActive]}>Create account</Text>
            </Pressable>
            <Pressable
              onPress={() => changeMode("signin")}
              disabled={busy}
              style={[styles.toggleBtn, mode === "signin" && styles.toggleActive]}
              accessibilityRole="button"
              accessibilityState={{ selected: mode === "signin" }}
            >
              <Text style={[styles.toggleText, mode === "signin" && styles.toggleTextActive]}>Sign in</Text>
            </Pressable>
          </View>

          <Text style={styles.headerNote}>{headerNote}</Text>

          <Card style={{ gap: 12 }}>
            <View>
              <Text style={styles.label}>Email</Text>
              <TextInput
                value={email}
                onChangeText={(value) => {
                  setEmail(value);
                  setConfirmationEmail(null);
                  setError(null);
                  setInfo(null);
                }}
                editable={!busy}
                placeholder="you@example.com"
                placeholderTextColor={Colors.inkFaint}
                keyboardType="email-address"
                autoCapitalize="none"
                autoComplete="email"
                autoCorrect={false}
                style={styles.input}
              />
            </View>
            {mode !== "reset" ? <View>
              <Text style={styles.label}>Password</Text>
              <TextInput
                value={password}
                onChangeText={setPassword}
                editable={!busy}
                placeholder={mode === "signup" ? "At least 8 characters" : "Password"}
                placeholderTextColor={Colors.inkFaint}
                secureTextEntry
                autoCapitalize="none"
                autoComplete={mode === "signup" ? "new-password" : "current-password"}
                style={styles.input}
                onSubmitEditing={submit}
                returnKeyType="go"
              />
            </View> : null}
            {mode === "signup" && source ? (
              <Text accessibilityLiveRegion="polite" style={styles.body}>
                Referred by {source}. We filled in their code. You can remove it before creating your account.
              </Text>
            ) : null}
            {mode === "signup" ? <CreatorCodeField entry={{ ...creatorCode, change: next => {
              edited.current = true;
              setSource(null);
              void installationReferral(true);
              changeCreatorCode(next);
            } }} editable={!busy} /> : null}

            {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
            {showConfirmation ? (
              <Text style={styles.body}>Check your inbox and spam folder for Petwell’s confirmation email. Open the link, then sign in.</Text>
            ) : null}
            {info ? <Text accessibilityLiveRegion="polite" style={styles.info}>{info}</Text> : null}

            <PrimaryButton
              label={busy ? "Please wait…" : mode === "signup" ? "Create account" : mode === "reset" ? "Send reset link" : "Sign in"}
              icon={busy ? undefined : mode === "signup" ? <Mail size={18} color="#fff" /> : <Check size={18} color="#fff" />}
              variant="primary"
              onPress={submit}
              disabled={!canSubmit}
              style={!canSubmit ? { opacity: 0.6 } : undefined}
            />
            {showConfirmation ? (
              <PrimaryButton label="Resend confirmation email" variant="outline" onPress={resendConfirmation} disabled={!emailValid || busy} />
            ) : null}
            {mode === "signin" ? (
              <Pressable accessibilityRole="button" disabled={busy} onPress={() => changeMode("reset")}>
                <Text style={styles.info}>Forgot password?</Text>
              </Pressable>
            ) : null}
            {busy ? <ActivityIndicator color={Colors.teal700} /> : null}
          </Card>

          <View style={styles.legalLinks}>
            <Link href="/privacy-policy" style={styles.legalLink}>Privacy Policy</Link>
            <Link href="/terms" style={styles.legalLink}>Terms of Use</Link>
          </View>
        </>
      )}
    </FormScrollView>
  );
}

const styles = StyleSheet.create({
  legalLinks: { flexDirection: "row", flexWrap: "wrap", columnGap: Space.md },
  legalLink: { ...Fonts.body, color: Colors.teal800, textDecorationLine: "underline", paddingVertical: 12 },
  container: { flex: 1, backgroundColor: Colors.cream },
  body: { ...Fonts.bodySoft, lineHeight: 21 },
  signedInRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  avatar: { width: 46, height: 46, borderRadius: 23, backgroundColor: Colors.teal50, alignItems: "center", justifyContent: "center" },
  email: { ...Fonts.h3, fontSize: 16 },
  signOut: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginTop: Space.lg,
    paddingVertical: 14,
    borderRadius: Radius.md,
    borderWidth: 1.5,
    borderColor: Colors.red100,
  },
  signOutText: { ...Fonts.h3, color: Colors.red600, fontSize: 15 },
  toggle: { flexDirection: "row", backgroundColor: Colors.cream2, borderRadius: Radius.pill, padding: 4, marginBottom: Space.md },
  toggleBtn: { flex: 1, paddingVertical: 10, borderRadius: Radius.pill, alignItems: "center" },
  toggleActive: { backgroundColor: Colors.teal700 },
  toggleText: { ...Fonts.small, color: Colors.inkSoft, fontWeight: "800" },
  toggleTextActive: { color: "#fff" },
  headerNote: { ...Fonts.small, color: Colors.inkSoft, lineHeight: 19, marginBottom: Space.md },
  label: { ...Fonts.tiny, color: Colors.inkFaint, letterSpacing: 0.5, marginBottom: 6 },
  input: {
    backgroundColor: Colors.cream,
    borderRadius: Radius.md,
    padding: Space.md,
    fontSize: 15,
    color: Colors.ink,
    borderWidth: 1,
    borderColor: Colors.hairline,
  },
  error: { ...Fonts.small, color: Colors.red600, lineHeight: 18 },
  info: { ...Fonts.small, color: Colors.teal700, lineHeight: 18 },
  note: { ...Fonts.small, color: Colors.inkFaint, textAlign: "center", marginTop: Space.lg, lineHeight: 18 },
});
