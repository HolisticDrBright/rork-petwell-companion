import assert from "node:assert/strict";
// @ts-expect-error Bun runtime helpers are not part of the app
import {mock} from "bun:test";
import {HOUSEHOLD_PLANS,storeProductFor,productFor,householdOfferReady,playTrial} from "../lib/purchases/plans";
import type {PurchasesPackage} from "../lib/purchases/types";

const packages=(trial:boolean)=>HOUSEHOLD_PLANS.map(tier=>{
  const identifier=storeProductFor(tier.id,true);
  const price=tier.monthly/100, priceString="$"+price.toFixed(2);
  const monthly={billingPeriod:{iso8601:"P1M"},billingCycleCount:0,recurrenceMode:1,
    price:{amountMicros:tier.monthly*10000,currencyCode:"USD",formatted:priceString}};
  const free={billingPeriod:{iso8601:"P2W"},billingCycleCount:1,recurrenceMode:2,
    price:{amountMicros:0,currencyCode:"USD",formatted:"Free"}};
  return {identifier:tier.id,product:{price,priceString,identifier,currencyCode:"USD",
    subscriptionPeriod:"P1M",introPrice:null, defaultOption:{
      id:trial?"monthly:trial-14d":"monthly",isBasePlan:!trial,storeProductId:identifier,
      productId:productFor(tier.id,"monthly"),pricingPhases:trial?[free,monthly]:[monthly]}}};
});
const validate=(items:ReturnType<typeof packages>)=>householdOfferReady(items.map(i=>i.product),true);
assert.ok(validate(packages(true)) && validate(packages(false)));
assert.equal(playTrial(packages(false)[0].product),"ineligible");
assert.equal(playTrial(packages(true)[1].product),"eligible");
assert.equal(householdOfferReady(packages(true).map(i=>i.product)),false);
for(const change of [
  (p:ReturnType<typeof packages>)=>p[1].product.defaultOption.pricingPhases[0].billingPeriod.iso8601="P1W",
  (p:ReturnType<typeof packages>)=>p[0].product.defaultOption.pricingPhases[1].price.amountMicros++,
  (p:ReturnType<typeof packages>)=>p[1].product.currencyCode="EUR",
  (p:ReturnType<typeof packages>)=>p[2].product.defaultOption.pricingPhases.pop(),
  (p:ReturnType<typeof packages>)=>p[2].product.defaultOption.id="monthly:other",
  (p:ReturnType<typeof packages>)=>p.pop(),
]){const invalid=packages(true);change(invalid);assert.equal(validate(invalid),false);}

let offers=packages(true), account="a", calls=0;
const customerInfo={entitlements:{active:{"Petwell Pro":{isActive:true}}}};
mock.module("react-native",()=>({Platform:{OS:"android"}}));
mock.module("react-native-purchases-ui",()=>({default:{}}));
mock.module("@/lib/backend",()=>({getAuthInfo:()=>({userId:account,isAnonymous:false})}));
mock.module("@/lib/purchases/config",()=>({ENTITLEMENT_ID:"Petwell Pro",PRO_SALES_ENABLED:true,REVENUECAT_API_KEY:"test",isPurchasesConfigured:true}));
mock.module("react-native-purchases",()=>({LOG_LEVEL:{ERROR:1},default:{
  configure(){},setLogLevel(){},addCustomerInfoUpdateListener(){},logIn:async()=>({customerInfo}),
  getAppUserID:async()=>"a",getOfferings:async()=>({current:null,all:{petwell_android_household:{availablePackages:offers}}}),
  purchasePackage:async()=>{calls++;return {customerInfo};},restorePurchases:async()=>customerInfo,
}}));
Object.assign(globalThis,{__DEV__:false});
const {subscriptionService:s}=await import("../services/subscriptionService.native");
s.configure(account);
await s.identify(account,false);
const selected=(await s.getOfferings())!.current!.availablePackages[0] as PurchasesPackage;
assert.equal(s.canRedeemOffer,false);
offers=packages(false);
assert.equal((await s.purchasePackage(selected)).ok,false,"a lost trial must never turn into a paid purchase");
assert.equal(calls,0);
offers=packages(true);
assert.equal((await s.purchasePackage(selected)).ok,true);
assert.equal((await s.restore()).isPro,true);
account="b";
assert.equal((await s.purchasePackage(selected)).ok,false);
assert.equal(calls,1);
console.log("PASS Google Play catalog, free and paid phases, lost trial, restore, account change");
