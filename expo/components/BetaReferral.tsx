import React, { useEffect, useState } from "react";
import { Modal, ScrollView, StyleSheet, Text, View } from "react-native";
import { Card, PrimaryButton } from "@/components/ui";
import Colors, { Fonts, Space } from "@/constants/colors";
import { getAuthInfo } from "@/lib/backend";
import { parseRedeem } from "@/lib/creatorCode";
import { referralOffer } from "@/lib/referralLink";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";
import { usePets } from "@/providers/PetProvider";
import { useSubscription } from "@/providers/SubscriptionProvider";
import { creatorCodeService } from "@/services/creatorCodeService";
import { installationReferral } from "@/services/installReferral";

export function BetaReferral() {
  const { isAuthenticated, authEmail } = usePets();
  const { ready } = useSubscription();
  const owner = isAuthenticated && authEmail && ready && isSupabaseConfigured ? getAuthInfo().userId : null;
  return owner ? <VerifiedOffer key={owner} owner={owner} /> : null;
}

// Never bind an unverified website submission silently. A code chosen in the
// app during signup takes priority, even if its first sync needs a retry.
function VerifiedOffer({ owner }: { owner: string }) {
  const [offer, setOffer] = useState<ReturnType<typeof referralOffer>>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    void installationReferral(true);
    void (async () => {
      const { data } = await supabase.auth.getSession();
      const user = data.session?.user;
      if (!user || user.id !== owner || !user.email_confirmed_at || user.user_metadata?.creator_code) return;
      if (Date.now() - Date.parse(user.created_at) > 31 * 86400000) return;
      if (!active || getAuthInfo().userId !== owner) return;
      const reply = await supabase.rpc("my_beta_referral", { p_action: "view", p_code: "" });
      if (active && !reply.error && getAuthInfo().userId === owner) setOffer(referralOffer(reply.data));
    })().catch(() => { /* Offline users can still use the manual code box. */ });
    return () => { active = false; };
  }, [owner]);
  if (!offer) return null;
  const decide = async (action: "apply" | "skip") => {
    if (busy || owner !== getAuthInfo().userId) return;
    setBusy(true);
    setError(false);
    try {
      const { data, error: failure } = await supabase.rpc("my_beta_referral", { p_action: action, p_code: offer.code });
      if (owner !== getAuthInfo().userId) return;
      if (failure) throw failure;
      if (action === "apply") {
        const result = parseRedeem(data);
        if (!result || result.status === "unknown") throw new Error("Unavailable");
        creatorCodeService.refreshAfterReferral();
      }
      setOffer(null);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal transparent visible animationType="fade" onRequestClose={() => { if (!busy) setOffer(null); }}>
      <ScrollView contentContainerStyle={styles.scrim}>
        <Card style={{ gap: Space.md, maxWidth: 470, width: "100%" }}>
          <Text style={Fonts.tiny}>YOUR BETA INVITATION</Text>
          <Text accessibilityRole="header" style={Fonts.h3}>Did {offer.name} refer you?</Text>
          <Text style={styles.body}>We found {offer.code} on a beta request for your email. If you subscribe, this partner can earn a commission. Your price stays the same. Once applied, the code can’t be changed.</Text>
          {error && <Text accessibilityRole="alert" style={styles.body}>We couldn’t confirm this referral. You can check it on the Pro screen before paying.</Text>}
          <View style={{ gap: 8 }}>
            <PrimaryButton label={busy ? "Please wait…" : "Apply referral"} disabled={busy} onPress={() => void decide("apply")} />
            <PrimaryButton variant="outline" disabled={busy} label={error ? "Close" : "Skip referral"} onPress={() => error ? setOffer(null) : void decide("skip")} />
          </View>
        </Card>
      </ScrollView>
    </Modal>
  );
}
const styles = StyleSheet.create({
  scrim: { backgroundColor: "rgba(11,38,33,0.54)", flexGrow: 1, alignItems: "center", justifyContent: "center", padding: Space.md },
  body: { fontSize: 16, lineHeight: 23, color: Colors.ink },
});
