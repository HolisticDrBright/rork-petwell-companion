import assert from "node:assert/strict";
// @ts-expect-error The project uses Bun's runtime test helpers without shipping them in the app.
import { mock } from "bun:test";
import type { PurchasesPackage } from "@/lib/purchases/types";
import { HOUSEHOLD_PLANS, productFor } from "../lib/purchases/plans";

import appConfig from "../app.json";
import { PRIVACY_POLICY } from "../lib/legal/content";

// An optional creator code is linked to an account for commission accounting.
const manifest=appConfig.expo.ios.privacyManifests;
const declarations=manifest.NSPrivacyCollectedDataTypes;
for (const type of ["PurchaseHistory", "CoarseLocation"]) {
  const entries=declarations.filter(row=>row.NSPrivacyCollectedDataType==="NSPrivacyCollectedDataType"+type);
  assert.equal(entries.length,1,type+" must have one declaration");
  assert.equal(entries[0].NSPrivacyCollectedDataTypeLinked,true);
  assert.equal(entries[0].NSPrivacyCollectedDataTypeTracking,false);
  assert.ok(entries[0].NSPrivacyCollectedDataTypePurposes.includes("NSPrivacyCollectedDataTypePurposeAnalytics"),
    type+" must disclose subscription analytics");
}
assert.equal(manifest.NSPrivacyTracking,false);
assert.ok(!declarations.some(row=>row.NSPrivacyCollectedDataType==="NSPrivacyCollectedDataTypePreciseLocation"));
const policy=PRIVACY_POLICY.sections.flatMap(section=>section.paragraphs).join(" ");
assert.match(policy,/RevenueCat[^.]*purchase history/i);
assert.match(policy,/country from your IP address/i);
for (const type of ["PurchaseHistory","OtherDataTypes"]) {
  const item=manifest.NSPrivacyCollectedDataTypes.find(row=>row.NSPrivacyCollectedDataType==="NSPrivacyCollectedDataType"+type);
  assert.ok(item?.NSPrivacyCollectedDataTypeLinked);
  assert.equal(item.NSPrivacyCollectedDataTypeTracking,false);
  assert.ok(item.NSPrivacyCollectedDataTypePurposes.includes("NSPrivacyCollectedDataTypePurposeOther"));
}

// No store connection. Exercise the native service with a simulated account switch.
const initial = "account-a";
let auth=initial, sdk="", count=0, loginFails=false, duringPurchase=false;
const state={entitlements:{active:{"Petwell Pro":{isActive:true}}}};
const packages=HOUSEHOLD_PLANS.map(p=>({
  identifier:p.id,
  product:{identifier:productFor(p.id,"monthly"),price:p.monthly/100,priceString:"$"+p.monthly/100,
    subscriptionPeriod:"P1M",currencyCode:"USD",introPrice:{price:0,period:"P2W",cycles:1}}
}));
let list=packages;
let appleCatalog=false;
let eligibilityOffline=false, switchDuringEligibility=false;
let planEligibility=2;
const fake={
  configure(){}, setLogLevel(){}, addCustomerInfoUpdateListener(){},
  getAppUserID:async()=>sdk, getCustomerInfo:async()=>state,
  async logIn(id:string){if(loginFails)throw Error("offline");sdk=id;return {customerInfo:state};},
  async logOut(){sdk="";},
  getOfferings:async()=>({
    current:{availablePackages:packages},
    all:appleCatalog ? {petwell_ios_household:{availablePackages:list}} : {}
  }),
  async purchasePackage(){count++; if(duringPurchase)auth="account-b";return {customerInfo:state};},
  restorePurchases:async()=>state,
  INTRO_ELIGIBILITY_STATUS:{
    INTRO_ELIGIBILITY_STATUS_UNKNOWN:0, INTRO_ELIGIBILITY_STATUS_INELIGIBLE:1,
    INTRO_ELIGIBILITY_STATUS_ELIGIBLE:2, INTRO_ELIGIBILITY_STATUS_NO_INTRO_OFFER_EXISTS:3,
  },
  checkTrialOrIntroductoryPriceEligibility:async()=>{
    if(eligibilityOffline)throw Error("offline");
    if(switchDuringEligibility)auth="account-b";
    return {one:{status:2},used:{status:1},unknown:{status:0},noOffer:{status:3},
      [packages[0].product.identifier]:{status:planEligibility}};
  },
};
mock.module("react-native",()=>({Platform:{OS:"ios"}}));
mock.module("react-native-purchases",()=>({default:fake,LOG_LEVEL:{DEBUG:0,ERROR:1}}));
mock.module("react-native-purchases-ui",()=>({default:{}}));
mock.module("@/lib/backend",()=>({getAuthInfo:()=>({userId:auth,isAnonymous:false})}));
mock.module("@/lib/purchases/config",()=>({ENTITLEMENT_ID:"Petwell Pro",PRO_SALES_ENABLED:true,REVENUECAT_API_KEY:"test",isPurchasesConfigured:true}));
Object.assign(globalThis,{__DEV__:false});
const {subscriptionService:s}=await import("../services/subscriptionService.native");
const pkg=packages[0] as unknown as PurchasesPackage;
s.configure(initial);
assert.equal((await s.purchasePackage(pkg)).ok,false);
await s.identify(initial,false);
// Even a plausible default never substitutes for the configured iOS catalog.
assert.equal((await s.getOfferings())?.current,null);
assert.equal((await s.purchasePackage(pkg)).ok,false);
assert.equal(count,0);
appleCatalog=true;
assert.equal((await s.getOfferings())?.current?.availablePackages.length,3);
assert.deepEqual(await s.getTrialEligibility(["one","used","unknown","absent","noOffer"]),{
  one:"eligible",used:"ineligible",unknown:"unknown",absent:"unknown",noOffer:"ineligible"
});
eligibilityOffline=true;
assert.deepEqual(await s.getTrialEligibility(["one"]),{});
eligibilityOffline=false;
switchDuringEligibility=true;
assert.deepEqual(await s.getTrialEligibility(["one"]),{}, "discard eligibility if the account changed");
switchDuringEligibility=false;
auth=initial;
list=packages.slice(0,2);
assert.equal((await s.purchasePackage(pkg)).ok,false);
list=packages.map(p=>({...p,product:{...p.product,priceString:"changed"}}));
assert.equal((await s.purchasePackage(pkg)).ok,false);
assert.equal(count,0);
list=packages;
planEligibility=1;
const withdrawn=await s.purchasePackage(pkg,"eligible");
assert.equal(withdrawn.ok,false);
assert.match(withdrawn.error??"",/No purchase started/);
eligibilityOffline=true;
assert.equal((await s.purchasePackage(pkg,"eligible")).ok,false);
assert.equal(count,0);
eligibilityOffline=false;
planEligibility=2;
assert.equal((await s.purchasePackage(pkg,"eligible")).isPro,true);
assert.equal((await s.restore()).isPro,true);
duringPurchase=true;
assert.equal((await s.purchasePackage(pkg)).ok,false);
assert.equal((await s.getSnapshot()).isPro,false);
assert.equal((await s.restore()).ok,false);
loginFails=true;
await s.identify(auth,false);
assert.equal((await s.purchasePackage(pkg)).ok,false);
await s.signOut();
assert.equal((await s.getSnapshot()).isPro,false);
assert.equal(count,2);
console.log("PASS iOS plans, eligibility, price changes, missing offers, restore, sign-out and account isolation");
