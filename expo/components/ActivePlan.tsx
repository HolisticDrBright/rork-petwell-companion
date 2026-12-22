import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { useSubscription } from "@/providers/SubscriptionProvider";
import { planStatus } from "@/lib/purchases/status";
import { clearTrialReminder, setTrialReminder, trialReminder } from "@/services/notificationsService";
import { getUserId } from "@/lib/backend";
import Colors, { Fonts, Space } from "@/constants/colors";
import { PrimaryButton } from "./ui";

export function ActivePlan({product, owned, price}:{product:string;owned:number;price?:string}) {
  const { customerInfo, entitlementId } = useSubscription();
  const status = planStatus(product, owned, customerInfo?.entitlements.active[entitlementId]);
  const details = status?.details;
  const end = details?.end;
  const owner = getUserId();
  const [scheduled, setScheduled] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    setScheduled(null);
    setNote("");
    if (end && details?.trial && details.renews) {
      void trialReminder(end).then(value => { if (live) setScheduled(value); })
        .catch(() => { if (live) setNote("Couldn’t check reminders."); });
    }
    return () => { live = false; };
  }, [owner, end, details?.trial, details?.renews]);
  if (!status) return null;
  const date = end ? new Date(end).toLocaleString() : "";
  async function toggle() {
    if (busy || !details || !owner || owner !== getUserId()) return;
    setBusy(true);
    setNote("");
    try {
      if (scheduled) {
        await clearTrialReminder();
        setScheduled(null);
      } else if (details.remindAt && await setTrialReminder(details.remindAt, details.end)) {
        if (owner !== getUserId()) { await clearTrialReminder(); return; }
        setScheduled(details.remindAt);
      } else setNote("Reminder unavailable. Check notification permissions and the trial end date.");
    } catch { setNote("Couldn’t change your reminder. Check it again before leaving."); }
    finally { setBusy(false); }
  }
  return <View style={{gap:Space.sm}}>
    <Text accessibilityRole="header" style={[Fonts.h2,{color:Colors.teal800}]}>{status.label} · {details?.trial ? "Free trial active" : "Active"}</Text>
    <Text style={Fonts.body}>{status.capacity}</Text>
    {!details ? <Text style={Fonts.bodySoft}>Refresh your plan to confirm billing details with your store.</Text> : <>
      {details.test && <Text style={Fonts.h3}>Test purchase · No real charge</Text>}
      {details.trial && <Text style={Fonts.body}>Free trial ends {date}</Text>}
      {details.billingIssue ? <Text style={Fonts.body}>{details.store} reported a billing issue. Review your subscription there.</Text> :
       details.renews ? <Text style={Fonts.body}>{details.test ? "Simulated renewal" : "Expected renewal"} · {date}{price ? " · " + price + "/month" : ""}</Text> :
       <Text style={Fonts.body}>Auto-renewal is off. Access ends {date}.</Text>}
      {details.renews && <Text style={Fonts.bodySoft}>{details.store} shows your final renewal price and any scheduled plan changes. Cancel at least 24 hours before the period ends to avoid renewal.</Text>}
      {details.trial && details.renews && (scheduled || details.remindAt) ? <>
        <Text style={Fonts.small}>{scheduled ? "Reminder set for " : "Optional reminder on this device · "}{new Date(scheduled ?? details.remindAt!).toLocaleString()}</Text>
        <PrimaryButton variant="outline" label={scheduled ? "Remove trial reminder" : "Remind me before renewal"} onPress={toggle} disabled={busy}/>
      </> : null}
      {!!note && <Text accessibilityRole="alert" style={Fonts.bodySoft}>{note}</Text>}
    </>}
  </View>;
}
