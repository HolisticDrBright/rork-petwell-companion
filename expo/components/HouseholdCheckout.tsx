import { trialTerms } from "@/lib/purchases/preview";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Platform, Text, View } from "react-native";
import { Card, PrimaryButton } from "@/components/ui";
import Colors, { Fonts, Space } from "@/constants/colors";
import { getAuthInfo, requireUserId } from "@/lib/backend";
import { HOUSEHOLD_PLANS, TRIAL_DAYS, householdOfferReady, mayShowCheckout, productFor, storeProductFor, playTrial } from "@/lib/purchases/plans";
import type { PurchasesPackage, TrialEligibilityByProduct } from "@/lib/purchases/types";
import { useSubscription } from "@/providers/SubscriptionProvider";
import { checkHousehold, type Access } from "@/services/householdAccess";
import { subscriptionService } from "@/services/subscriptionService";
import { ActivePlan } from "./ActivePlan";

const play = Platform.OS === "android";
const store = play ? "Google Play" : "Apple";
export function HouseholdCheckout({ children, revision=0 }: React.PropsWithChildren<{revision?:number}>) {
  const router=useRouter();
  const {from}=useLocalSearchParams<{from?:string}>();
  const [pendingOwner,setPendingOwner]=useState<string|null>(null);
  const {ready,offerings,refresh,purchase,isPro,customerInfo,entitlementId}=useSubscription();
  const currentProduct = customerInfo?.entitlements.active[entitlementId]?.productIdentifier;
  const [access,setAccess]=useState<Access|null>(null);
  const [trials,setTrials]=useState<TrialEligibilityByProduct>({});
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  const lock=useRef(false);
  const owner=getAuthInfo().userId;
  const packages=offerings?.current?.availablePackages;
  const valid=!!packages && householdOfferReady(packages.map(p=>p.product),play);
  const trialFor = (pkg: PurchasesPackage) => play
    ? playTrial(pkg.product) ?? "unknown" : trials[pkg.product.identifier] ?? "unknown";
  const waiting = !!owner && (pendingOwner===owner || isPro) && !access?.product && (!access?.reviewAccess || access.appleReviewCheckout === true);
  const choosing = valid && !!access && mayShowCheckout(access, Platform.OS) && !access.product && !isPro && !waiting;
  const canTry = choosing && HOUSEHOLD_PLANS.some(tier => {
    const pkg=packages?.find(p=>p.product.identifier===storeProductFor(tier.id,play));
    return pkg && access.owned <= tier.pets && trialFor(pkg) !== "ineligible";
  });
  const request=useRef(0);
  const invalidate=useCallback(()=>{ ++request.current; },[]);
  const load=useCallback(async()=>{
    const sequence=++request.current;
    const id=requireUserId();
    try {
      const [next,eligibility]=await Promise.all([checkHousehold(),
        subscriptionService.getTrialEligibility(HOUSEHOLD_PLANS.map(p=>productFor(p.id,"monthly")))]);
      if(sequence!==request.current || getAuthInfo().userId!==id)return;
      setAccess(next);
      if (next.product) setPendingOwner(null);
      setTrials(eligibility);
      setMessage("");
    } catch(error) {
      if(sequence!==request.current || getAuthInfo().userId!==id)return;
      setAccess(null);
      setTrials({});
      throw error;
    }
  },[]);
  useEffect(()=>{
    setAccess(null);
    setTrials({});
    setMessage("");
    if(!ready || !owner) return;
    const check=()=>void load().catch(()=>{
      if(getAuthInfo().userId===owner) setMessage("Couldn’t check your plan. Please try again.");
    });
    check();
    const listener=AppState.addEventListener("change",state=>{
      if(state==="active" && !lock.current) check();
    });
    return ()=>{ invalidate(); listener.remove(); };
  },[ready,owner,isPro,currentProduct,load,revision,invalidate]);
  // Poll only the entitlement. Never repeat a purchase while the webhook catches up.
  useEffect(()=>{
    if(!waiting || !ready || !owner) return;
    let cancelled=false;
    let timer: ReturnType<typeof setTimeout>;
    const schedule=(index:number)=>{
      const delay=[1500,3000,6000,12000][index];
      if(!delay || cancelled) return;
      timer=setTimeout(async()=>{
        if(cancelled || getAuthInfo().userId!==owner) return;
        if(!lock.current) {
          try { await load(); }
          catch { if(!cancelled) setMessage("Still waiting for confirmation. Refresh or restore your purchase."); }
        }
        schedule(index+1);
      },delay);
    };
    schedule(0);
    return ()=>{cancelled=true;clearTimeout(timer);};
  },[waiting,owner,ready,load]);
  const run=async(pkg?:PurchasesPackage)=>{
    if(lock.current)return;
    lock.current=true;
    setBusy(true);
    setMessage("");
    let storeOpened=false;
    try {
      if(!pkg){await refresh();await load();return;}
      ++request.current;
      const id=requireUserId();
      const latest=await checkHousehold();
      if(requireUserId()!==id)throw Error("Account changed");
      setAccess(latest);
      const tier=HOUSEHOLD_PLANS.find(p=>storeProductFor(p.id,play)===pkg.product.identifier);
      if(!tier || !mayShowCheckout(latest, Platform.OS) || latest.owned>tier.pets || latest.product || requireUserId()!==id) {
        setMessage("Your plan or pet count changed. Review your options again.");
        return;
      }
      storeOpened=true;
      const result=await purchase(pkg,trialFor(pkg));
      if(requireUserId()!==id)throw Error("Account changed");
      if(result.cancelled)return;
      if(result.pending)setPendingOwner(id);
      if(!result.ok){setMessage(result.error||"The store did not confirm this purchase.");return;}
      setPendingOwner(id);
      ++request.current;
      const updated=await checkHousehold();
      if(requireUserId()!==id)throw Error("Account changed");
      setAccess(updated);
      if(updated.product) setPendingOwner(null);
      setMessage(updated.product===productFor(tier.id,"monthly")?"Your plan is active. You can return to your pet profile.":"Awaiting confirmation. Refresh your plan or restore purchases before trying again.");
    } catch {
      if(getAuthInfo().userId!==owner)return;
      setAccess(null);
      setTrials({});
      setMessage(storeOpened?"We could not confirm access yet. Check your store subscriptions or restore your purchase before retrying.":"Couldn’t check your plan. No purchase was started.");
    } finally {lock.current=false;setBusy(false);}
  };
  return <View style={{gap:Space.md}}>
    {choosing && <Card style={{gap:Space.sm, backgroundColor:Colors.teal50}}>
      <Text accessibilityRole="header" style={[Fonts.h2, {color:Colors.teal900}]}>
        {canTry ? `${TRIAL_DAYS}-day free trial if eligible` : "Monthly billing"}
      </Text>
      <Text style={Fonts.body}>
        {canTry
          ? "Check the offer from "+store+" before confirming. If it doesn’t show a free trial, billing starts immediately."
          : "No trial is available for your plan options. Billing starts when you confirm."}
      </Text>
    </Card>}
    {children}
    <Card style={{gap:10}}>
      <Text style={Fonts.h3}>Your household</Text>
      <Text style={Fonts.bodySoft}>An active plan lets you add pets and request new AI analyses. Pets shared with you don’t count toward your limit. Manual logs, existing records, emergency guidance, exports and account deletion remain available if your plan ends.</Text>
      {access && <Text style={Fonts.bodySoft}>Pets you own · {access.owned}</Text>}
      {access?.product && <ActivePlan product={access.product} owned={access.owned} price={valid ? packages?.find(p=>p.product.identifier.split(":")[0]===access.product)?.product.priceString : undefined} />}
      {access?.reviewAccess === true && <Text style={Fonts.bodySoft}>Store review access is active. You can add pets and use all included features without a purchase or trial.</Text>}
      {choosing && access.reviewAccess === true && <Text style={Fonts.bodySoft}>The Apple subscription options below are optional for review.</Text>}
      {!waiting && (!valid || !access?.enabled) && !access?.product && access?.reviewAccess !== true && !message &&
        <Text style={Fonts.bodySoft}>{!ready || (owner && !access) ? "Checking availability…" :
          access?.enabled ? "We couldn’t verify the current plans with "+store+". Check your store account and connection, then refresh your plan." :
          "Plans are unavailable for this account right now."}</Text>}
      {waiting && <Text style={Fonts.bodySoft}>We’re checking for your plan automatically. If it hasn’t appeared, refresh or restore. Don’t purchase again.</Text>}
      {from==="add-pet" && access?.canAdd && router.canGoBack() && <PrimaryButton label="Return to pet details" onPress={()=>router.back()}/>}
      {!!message && <Text accessibilityRole="alert" style={Fonts.bodySoft}>{message}</Text>}
      <PrimaryButton label="Refresh plan" disabled={busy} variant="outline" onPress={()=>void run()}/>
    </Card>
    {choosing && <>
      <Text accessibilityRole="header" style={Fonts.h2}>Choose a monthly plan</Text>
      <Text style={Fonts.bodySoft}>Plans renew automatically at the monthly price shown. To avoid a charge, cancel in your {store} subscriptions at least 24 hours before your trial or billing period ends.</Text>
      {HOUSEHOLD_PLANS.map(tier=>{
        const pkg=packages?.find(p=>p.product.identifier===storeProductFor(tier.id,play));
        if(!pkg)return null;
        const trial=trialFor(pkg);
        const price=pkg.product.priceString;
        const small=access.owned>tier.pets;
        const terms = trialTerms(trial,price);
        return <Card key={tier.id} style={{gap:10}}>
          <Text accessibilityRole="header" style={Fonts.h3}>{tier.label} · {tier.pets===1?"One pet":tier.pets===4?"Up to four pets":"Unlimited pets"}</Text>
          {small?<Text style={Fonts.bodySoft}>{price}/month · Your household has more pets than this plan covers.</Text>:<>
            <Text style={[Fonts.h2, {color:Colors.teal800}]}>{terms}</Text>
            {trial === "unknown" && <Text style={Fonts.bodySoft}>Without a trial, billing starts when you confirm.</Text>}
            <PrimaryButton label={"Review "+tier.label+" with "+store} accessibilityHint={terms + ". Check the offer before confirming."} disabled={busy} onPress={()=>void run(pkg)}/>
          </>}
        </Card>;
      })}
    </>}
    <PrimaryButton label="Terms of Use" variant="outline" disabled={busy} onPress={()=>router.push("/terms")}/>
    <PrimaryButton label="Privacy Policy" variant="outline" disabled={busy} onPress={()=>router.push("/privacy-policy")}/>
  </View>;
}
