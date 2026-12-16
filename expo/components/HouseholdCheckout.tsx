import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { Card, PrimaryButton } from "@/components/ui";
import { Fonts, Space } from "@/constants/colors";
import { getAuthInfo, requireUserId } from "@/lib/backend";
import { HOUSEHOLD_PLANS, householdOfferReady, productFor } from "@/lib/purchases/plans";
import type { PurchasesPackage } from "@/lib/purchases/types";
import { useSubscription } from "@/providers/SubscriptionProvider";
import { checkHousehold, type Access } from "@/services/householdAccess";
import { subscriptionService } from "@/services/subscriptionService";

export function HouseholdCheckout() {
  const router=useRouter();
  const {ready,offerings,refresh,purchase,isPro}=useSubscription();
  const [access,setAccess]=useState<Access|null>(null);
  const [eligible,setEligible]=useState<string[]>([]);
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  const lock=useRef(false);
  const owner=getAuthInfo().userId;
  const packages=offerings?.current?.availablePackages;
  const valid=!!packages && householdOfferReady(packages.map(p=>p.product));
  const load=useCallback(async()=>{
    const id=requireUserId();
    const [next,trials]=await Promise.all([checkHousehold(),
      subscriptionService.eligibleTrials(HOUSEHOLD_PLANS.map(p=>productFor(p.id,"monthly")))]);
    if(requireUserId()!==id)return;
    setAccess(next);
    setEligible(trials);
  },[]);
  useEffect(()=>{
    setAccess(null);
    setEligible([]);
    setMessage("");
    if(ready && owner) void load().catch(()=>setMessage("Couldn’t check your plan. Please try again."));
  },[ready,owner,isPro,load]);
  const run=async(pkg?:PurchasesPackage)=>{
    if(lock.current)return;
    lock.current=true;
    setBusy(true);
    setMessage("");
    let storeOpened=false;
    try {
      if(!pkg){await refresh();await load();return;}
      const id=requireUserId();
      const latest=await checkHousehold();
      setAccess(latest);
      const tier=HOUSEHOLD_PLANS.find(p=>productFor(p.id,"monthly")===pkg.product.identifier);
      if(!tier || !latest.enabled || latest.owned>tier.pets || latest.product || requireUserId()!==id) {
        setMessage("Your plan or pet count changed. Review your options again.");
        return;
      }
      storeOpened=true;
      const result=await purchase(pkg);
      if(result.cancelled)return;
      if(!result.ok){setMessage(result.error||"The App Store did not confirm this purchase.");return;}
      const updated=await checkHousehold();
      if(requireUserId()!==id)throw Error("Account changed");
      setAccess(updated);
      setMessage(updated.product===pkg.product.identifier?"Your plan is active. You can return to your pet profile.":"Awaiting confirmation. Refresh your plan or restore purchases before trying again.");
    } catch {
      setMessage(storeOpened?"We could not confirm access yet. Check your Apple subscriptions or restore your purchase before retrying.":"Couldn’t check your plan. No purchase was started.");
    } finally {lock.current=false;setBusy(false);}
  };
  return <View style={{gap:Space.md,marginTop:Space.md}}>
    <Card style={{gap:10}}>
      <Text style={Fonts.h3}>Your household</Text>
      <Text style={Fonts.bodySoft}>An active plan lets you add pets and request new AI analyses. Pets shared with you don’t count toward your limit. Manual logs, existing records, emergency guidance, exports and account deletion remain available if your plan ends.</Text>
      {access && <Text style={Fonts.bodySoft}>Pets you own · {access.owned}</Text>}
      {access?.product && <Text style={Fonts.h3}>{HOUSEHOLD_PLANS.find(p=>productFor(p.id,"monthly")===access.product)?.label} · Active</Text>}
      {(!valid || !access?.enabled) && !access?.product && <Text style={Fonts.bodySoft}>{!ready || (owner && !access && !message)?"Checking availability…":"Plans are unavailable for this account right now."}</Text>}
      {isPro && !access?.product && <Text style={Fonts.bodySoft}>We’re waiting for your plan to sync. Refresh before adding a pet. Don’t purchase again.</Text>}
      {!!message && <Text accessibilityRole="alert" style={Fonts.bodySoft}>{message}</Text>}
      <PrimaryButton label="Refresh plan" disabled={busy} variant="outline" onPress={()=>void run()}/>
    </Card>
    {valid && access?.enabled && !access.product && !isPro && <>
      <Text style={Fonts.h3}>Choose a monthly plan</Text>
      <Text style={Fonts.bodySoft}>Apple charges your account when you confirm or when an eligible trial ends. Plans renew monthly at the price shown unless cancelled at least 24 hours before the end of your trial or billing period. Manage or cancel in Apple subscriptions.</Text>
      {HOUSEHOLD_PLANS.map(tier=>{
        const pkg=packages?.find(p=>p.product.identifier===productFor(tier.id,"monthly"));
        if(!pkg)return null;
        const trial=eligible.includes(pkg.product.identifier);
        const price=pkg.product.priceString;
        const small=access.owned>tier.pets;
        return <Card key={tier.id} style={{gap:10}}>
          <Text style={Fonts.h3}>{tier.label} · {price}/month</Text>
          <Text style={Fonts.bodySoft}>{tier.pets===1?"One pet":tier.pets===4?"Up to four pets":"Unlimited pets"}</Text>
          {small?<Text style={Fonts.bodySoft}>Your household has more pets than this plan covers.</Text>:<>
            {trial && <Text style={Fonts.bodySoft}>14 days free for eligible accounts, then {price} every month. Apple confirms eligibility.</Text>}
            <PrimaryButton label={"Review "+tier.label+" with Apple"} disabled={busy} onPress={()=>void run(pkg)}/>
          </>}
        </Card>;
      })}
    </>}
    <PrimaryButton label="Terms of Use" variant="outline" disabled={busy} onPress={()=>router.push("/terms")}/>
    <PrimaryButton label="Privacy Policy" variant="outline" disabled={busy} onPress={()=>router.push("/privacy-policy")}/>
  </View>;
}
