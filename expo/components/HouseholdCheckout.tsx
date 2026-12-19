import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { Card, PrimaryButton } from "@/components/ui";
import Colors, { Fonts, Space } from "@/constants/colors";
import { getAuthInfo, requireUserId } from "@/lib/backend";
import { HOUSEHOLD_PLANS, TRIAL_DAYS, householdOfferReady, productFor } from "@/lib/purchases/plans";
import type { PurchasesPackage, TrialEligibilityByProduct } from "@/lib/purchases/types";
import { useSubscription } from "@/providers/SubscriptionProvider";
import { checkHousehold, type Access } from "@/services/householdAccess";
import { subscriptionService } from "@/services/subscriptionService";
import { ActivePlan } from "./ActivePlan";

export function HouseholdCheckout({ children }: React.PropsWithChildren) {
  const router=useRouter();
  const {ready,offerings,refresh,purchase,isPro,customerInfo,entitlementId}=useSubscription();
  const currentProduct = customerInfo?.entitlements.active[entitlementId]?.productIdentifier;
  const [access,setAccess]=useState<Access|null>(null);
  const [trials,setTrials]=useState<TrialEligibilityByProduct>({});
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  const lock=useRef(false);
  const owner=getAuthInfo().userId;
  const packages=offerings?.current?.availablePackages;
  const valid=!!packages && householdOfferReady(packages.map(p=>p.product));
  const choosing = valid && access?.enabled && !access.product && !isPro;
  const canTry = choosing && HOUSEHOLD_PLANS.some(tier =>
    access.owned <= tier.pets && trials[productFor(tier.id, "monthly")] !== "ineligible"
  );
  const load=useCallback(async()=>{
    const id=requireUserId();
    const [next,eligibility]=await Promise.all([checkHousehold(),
      subscriptionService.getTrialEligibility(HOUSEHOLD_PLANS.map(p=>productFor(p.id,"monthly")))]);
    if(requireUserId()!==id)return;
    setAccess(next);
    setTrials(eligibility);
  },[]);
  useEffect(()=>{
    setAccess(null);
    setTrials({});
    setMessage("");
    if(ready && owner) void load().catch(()=>setMessage("Couldn’t check your plan. Please try again."));
  },[ready,owner,isPro,currentProduct,load]);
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
  return <View style={{gap:Space.md}}>
    {choosing && <Card style={{gap:Space.sm, backgroundColor:Colors.teal50}}>
      <Text accessibilityRole="header" style={[Fonts.h2, {color:Colors.teal900}]}>
        {canTry ? `${TRIAL_DAYS}-day free trial if eligible` : "Monthly billing"}
      </Text>
      <Text style={Fonts.body}>
        {canTry
          ? "You can use one free trial across all three plans. Check Apple’s screen before confirming. If it doesn’t show a free trial, Apple charges you immediately."
          : "No trial is available for your plan options. Apple charges you when you confirm."}
      </Text>
    </Card>}
    {children}
    <Card style={{gap:10}}>
      <Text style={Fonts.h3}>Your household</Text>
      <Text style={Fonts.bodySoft}>An active plan lets you add pets and request new AI analyses. Pets shared with you don’t count toward your limit. Manual logs, existing records, emergency guidance, exports and account deletion remain available if your plan ends.</Text>
      {access && <Text style={Fonts.bodySoft}>Pets you own · {access.owned}</Text>}
      {access?.product && <ActivePlan product={access.product} owned={access.owned} price={valid ? packages?.find(p=>p.product.identifier===access.product)?.product.priceString : undefined} />}
      {(!valid || !access?.enabled) && !access?.product && <Text style={Fonts.bodySoft}>{!ready || (owner && !access && !message)?"Checking availability…":"Plans are unavailable for this account right now."}</Text>}
      {isPro && !access?.product && <Text style={Fonts.bodySoft}>We’re waiting for your plan to sync. Refresh before adding a pet. Don’t purchase again.</Text>}
      {!!message && <Text accessibilityRole="alert" style={Fonts.bodySoft}>{message}</Text>}
      <PrimaryButton label="Refresh plan" disabled={busy} variant="outline" onPress={()=>void run()}/>
    </Card>
    {choosing && <>
      <Text accessibilityRole="header" style={Fonts.h2}>Choose a monthly plan</Text>
      <Text style={Fonts.bodySoft}>Plans renew automatically at the monthly price shown. To avoid a charge, cancel in Apple Subscriptions at least 24 hours before your trial or billing period ends.</Text>
      {HOUSEHOLD_PLANS.map(tier=>{
        const pkg=packages?.find(p=>p.product.identifier===productFor(tier.id,"monthly"));
        if(!pkg)return null;
        const trial=trials[pkg.product.identifier] ?? "unknown";
        const price=pkg.product.priceString;
        const small=access.owned>tier.pets;
        const terms = trial === "eligible" ? `${TRIAL_DAYS} days free, then ${price}/month`
          : trial === "ineligible" ? `${price}/month starting today`
          : `${TRIAL_DAYS} days free if eligible, then ${price}/month`;
        return <Card key={tier.id} style={{gap:10}}>
          <Text accessibilityRole="header" style={Fonts.h3}>{tier.label} · {tier.pets===1?"One pet":tier.pets===4?"Up to four pets":"Unlimited pets"}</Text>
          {small?<Text style={Fonts.bodySoft}>{price}/month · Your household has more pets than this plan covers.</Text>:<>
            <Text style={[Fonts.h2, {color:Colors.teal800}]}>{terms}</Text>
            {trial === "unknown" && <Text style={Fonts.bodySoft}>Without a trial, billing starts when you confirm.</Text>}
            <PrimaryButton label={"Review "+tier.label+" with Apple"} accessibilityHint={terms + ". Check the offer before confirming."} disabled={busy} onPress={()=>void run(pkg)}/>
          </>}
        </Card>;
      })}
    </>}
    <PrimaryButton label="Terms of Use" variant="outline" disabled={busy} onPress={()=>router.push("/terms")}/>
    <PrimaryButton label="Privacy Policy" variant="outline" disabled={busy} onPress={()=>router.push("/privacy-policy")}/>
  </View>;
}
