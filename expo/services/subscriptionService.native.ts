import { Platform } from "react-native";
import Purchases, { LOG_LEVEL } from "react-native-purchases";
import RevenueCatUI from "react-native-purchases-ui";
import { getAuthInfo } from "@/lib/backend";
import { ENTITLEMENT_ID, PRO_SALES_ENABLED, REVENUECAT_API_KEY, isPurchasesConfigured } from "@/lib/purchases/config";
import { householdOfferReady, IOS_HOUSEHOLD_OFFERING } from "@/lib/purchases/plans";
import type { CustomerInfo, PurchaseOutcome, SubscriptionService, SubscriptionSnapshot, TrialEligibilityByProduct } from "@/lib/purchases/types";

async function storeOffers() {
  const offers = await Purchases.getOfferings();
  if (Platform.OS !== "ios") return offers;
  return { ...offers, current: offers.all[IOS_HOUSEHOLD_OFFERING] ?? null };
}

const EMPTY: SubscriptionSnapshot = { isPro:false, customerInfo:null };
const NO_ACCOUNT = "Please confirm your Petwell account and try again.";
const listeners = new Set<(snap: SubscriptionSnapshot) => void>();
let configured = false;
let identity: string | null = null;
let revision = 0;
let identityQueue = Promise.resolve();
let buying = false;

function toSnapshot(info: CustomerInfo): SubscriptionSnapshot {
  return {isPro: !!info.entitlements.active[ENTITLEMENT_ID]?.isActive, customerInfo:info};
}
function emit(snap: SubscriptionSnapshot) {
  for(const cb of listeners) cb(snap);
}
async function matches(owner: string | null, version: number) {
  if(!configured || !owner || owner!==identity || version!==revision) return false;
  const actual = await Purchases.getAppUserID().catch(()=>null);
  const auth = getAuthInfo();
  return version===revision && actual===owner && auth.userId===owner && !auth.isAnonymous;
}
async function current(): Promise<SubscriptionSnapshot> {
  const owner=identity, version=revision;
  if (!owner) return EMPTY;
  try {
    const info = await Purchases.getCustomerInfo();
    return await matches(owner,version) ? toSnapshot(info) : EMPTY;
  } catch { return EMPTY; }
}

async function transaction(run:()=>Promise<CustomerInfo>):Promise<PurchaseOutcome>{
  const owner=identity, version=revision;
  if(buying) return {ok:false,isPro:false,error:"A store request is already in progress."};
  buying=true;
  try {
    if(!await matches(owner,version)) return {ok:false,isPro:false,error:NO_ACCOUNT};
    const info=await run();
    if(!await matches(owner,version))return {ok:false,isPro:false,error:"Account changed. Check your Apple subscriptions before trying again."};
    const snap=toSnapshot(info);
    emit(snap);
    return {ok:true,isPro:snap.isPro};
  } catch(e) {
    if((e as {userCancelled?:boolean})?.userCancelled) return {ok:false,isPro:false,cancelled:true};
    return {ok:false,isPro:false,error:"Couldn’t confirm this request. Check your Apple subscriptions or use Restore purchases."};
  } finally {buying=false;}
}

export const subscriptionService:SubscriptionService={
  isSupported:isPurchasesConfigured,
  get canRedeemOffer(){
    return !!identity && PRO_SALES_ENABLED && process.env.EXPO_PUBLIC_IOS_PARTNER_OFFERS==="1";
  },
  async redeemOffer(){
    if(!this.canRedeemOffer || !await matches(identity,revision)) throw Error(NO_ACCOUNT);
    await Purchases.presentCodeRedemptionSheet();
  },
  configure(appUserId) {
    if(configured || !isPurchasesConfigured)return;
    try {
      Purchases.setLogLevel(__DEV__?LOG_LEVEL.DEBUG:LOG_LEVEL.ERROR);
      Purchases.configure({apiKey:REVENUECAT_API_KEY,appUserID:appUserId??undefined});
      configured=true;
      // Read back from the current identity instead of trusting an event for a prior account.
      Purchases.addCustomerInfoUpdateListener(()=>{
        const seen=revision;
        void current().then(s=>{if(seen===revision && s.customerInfo)emit(s);});
      });
    } catch { configured=false; }
  },
  async identify(userId,isAnonymous) {
    if(!configured)return;
    const seen=++revision;
    identity=null;
    emit(EMPTY);
    if(!userId || isAnonymous) return;
    identityQueue=identityQueue.then(async()=>{
      if(seen!==revision)return;
      const {customerInfo}=await Purchases.logIn(userId);
      if(seen!==revision)return;
      identity=userId;
      if(await matches(userId,seen))emit(toSnapshot(customerInfo));
    }).catch(()=>{ if(seen===revision)identity=null; });
    await identityQueue;
  },
  async signOut() {
    ++revision;
    identity=null;
    emit(EMPTY);
    if(!configured)return;
    identityQueue=identityQueue.then(async()=>{await Purchases.logOut();}).catch(()=>{});
    await identityQueue;
  },
  getSnapshot:current,
  async getOfferings(){
    if(!configured || !identity)return null;
    const owner=identity, version=revision;
    try {
      const offers=await storeOffers();
      return await matches(owner,version) ? offers : null;
    } catch {return null;}
  },
  async getTrialEligibility(productIds) {
    const owner = identity, version = revision;
    if (!PRO_SALES_ENABLED || !await matches(owner, version)) return {};
    try {
      const results = await Purchases.checkTrialOrIntroductoryPriceEligibility(productIds);
      if (!await matches(owner, version)) return {};
      const status = Purchases.INTRO_ELIGIBILITY_STATUS;
      const trials: TrialEligibilityByProduct = {};
      for (const id of productIds) {
        const answer = results[id]?.status;
        if (answer === status.INTRO_ELIGIBILITY_STATUS_ELIGIBLE) trials[id] = "eligible";
        else if (answer === status.INTRO_ELIGIBILITY_STATUS_INELIGIBLE ||
                 answer === status.INTRO_ELIGIBILITY_STATUS_NO_INTRO_OFFER_EXISTS) trials[id] = "ineligible";
        else trials[id] = "unknown";
      }
      return trials;
    } catch { return {}; }
  },
  async purchasePackage(pkg){
    if(!PRO_SALES_ENABLED || Platform.OS!=="ios")return {ok:false,isPro:false,error:"Purchases are unavailable."};
    const owner=identity, version=revision;
    return transaction(async()=>{
      const packages=(await storeOffers()).current?.availablePackages??[];
      const match=packages.find(p=>p.identifier===pkg.identifier && p.product.identifier===pkg.product.identifier
        && p.product.currencyCode===pkg.product.currencyCode && p.product.price===pkg.product.price
        && p.product.priceString===pkg.product.priceString);
      if(!match || !householdOfferReady(packages.map(p=>p.product)) || !await matches(owner,version))throw Error("Offer changed");
      return (await Purchases.purchasePackage(match)).customerInfo;
    });
  },
  restore(){return transaction(()=>Purchases.restorePurchases());},
  // Only the household checkout can sell plans. Generic paywalls cannot check capacity.
  async presentPaywall(){return "not_presented";},
  async presentPaywallIfNeeded(){return "not_presented";},
  async presentCustomerCenter(){
    if(!await matches(identity,revision))throw Error(NO_ACCOUNT);
    await RevenueCatUI.presentCustomerCenter();
  },
  addListener(cb){listeners.add(cb);return ()=>{listeners.delete(cb);};},
  async setCreatorCode(code){
    if(!configured)return;
    if(!await matches(identity,revision))throw Error(NO_ACCOUNT);
    await Purchases.setAttributes({ creator_code: code });
  },
};
