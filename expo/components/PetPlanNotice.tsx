import React, { useCallback, useState } from "react";
import { Platform, Text } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { Card, PrimaryButton } from "@/components/ui";
import { Fonts } from "@/constants/colors";
import { getUserId } from "@/lib/backend";
import { householdOfferReady, planForOwnedPets, playTrial, storeProductFor } from "@/lib/purchases/plans";
import { petAccessMessage, trialTerms } from "@/lib/purchases/preview";
import type { TrialEligibility } from "@/lib/purchases/types";
import { useSubscription } from "@/providers/SubscriptionProvider";
import { checkHousehold, type Access } from "@/services/householdAccess";
import { subscriptionService } from "@/services/subscriptionService";

export function PetPlanNotice({onChecked}: {onChecked:()=>void}) {
  const router=useRouter();
  const {ready,offerings,isPro}=useSubscription();
  const owner=getUserId();
  const [state,setState]=useState<{access:Access;trial:TrialEligibility}|null>();
  const [revision,recheck]=useState(0);
  const play=Platform.OS==="android";
  useFocusEffect(useCallback(()=>{
    let live=true;
    setState(undefined);
    if(!ready || !owner) return;
    void (async()=>{
      try {
        const access=await checkHousehold();
        if(!live || getUserId()!==owner) return;
        const id=storeProductFor(planForOwnedPets(access.owned+1).id,play);
        const trials=play || access.product || access.canAdd || isPro ? {} :
          await subscriptionService.getTrialEligibility([id]).catch(()=>({}));
        const trial=(trials as Record<string,TrialEligibility>)[id] ?? "unknown";
        if(!live || getUserId()!==owner) return;
        setState({access,trial});
        if(access.canAdd) onChecked();
      } catch { if(live && getUserId()===owner) setState(null); }
    })();
    return ()=>{live=false};
  },[owner,ready,isPro,play,revision,onChecked]));
  if(state?.access.canAdd) return null;
  if(state===undefined) return <Text style={Fonts.body}>Checking your pet limit…</Text>;
  if(!state) return <Card style={{gap:10}}>
    <Text accessibilityRole="alert" style={Fonts.body}>Couldn’t verify your plan. You can keep editing your draft.</Text>
    <PrimaryButton variant="outline" label="Check plan again" onPress={()=>recheck(n=>n+1)}/>
  </Card>;
  const {access}=state;
  const tier=planForOwnedPets(access.owned+1);
  const products=offerings?.current?.availablePackages.map(p=>p.product)??[];
  const product=householdOfferReady(products,play) ? products.find(p=>p.identifier===storeProductFor(tier.id,play)) : null;
  const trial=product && play ? playTrial(product)??"unknown" : state.trial;
  return <Card style={{gap:10}}>
    <Text accessibilityRole="header" style={Fonts.h3}>Before you add a pet</Text>
    <Text style={Fonts.body}>{petAccessMessage(access,isPro)}</Text>
    {!access.product && !isPro && (product ? <>
      <Text style={Fonts.h3}>{tier.label} · {tier.pets===1?"One pet":tier.pets===4?"Up to four pets":"Unlimited pets"}</Text>
      <Text style={Fonts.body}>{trialTerms(trial, product.priceString)}</Text>
      <Text style={Fonts.small}>Renews monthly until canceled. If the store doesn’t show a trial, billing starts when you confirm.</Text>
    </> : <Text style={Fonts.small}>Store pricing is unavailable. Check the offer before continuing.</Text>)}
    <Text style={Fonts.small}>Return here after reviewing your plan to finish saving. Your entries stay on this screen.</Text>
    <PrimaryButton label="Review my plan" onPress={()=>router.push({pathname:"/premium",params:{from:"add-pet"}})}/>
  </Card>;
}
