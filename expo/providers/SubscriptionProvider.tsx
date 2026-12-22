import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

import { getAuthInfo } from "@/lib/backend";
import { ENTITLEMENT_ID } from "@/lib/purchases/config";
import type {
  CustomerInfo,
  PaywallOutcome,
  PurchaseOutcome,
  PurchasesOffering,
  PurchasesOfferings,
  PurchasesPackage,
  TrialEligibility,
} from "@/lib/purchases/types";
import { supabase } from "@/lib/supabase";
import { usePets } from "@/providers/PetProvider";
import { creatorCodeService } from "@/services/creatorCodeService";
import { subscriptionService } from "@/services/subscriptionService";
import { AppState } from "react-native";
import { clearTrialReminder } from "@/services/notificationsService";

interface SubscriptionContextValue {
  /** Initial entitlement + offerings have loaded. */
  ready: boolean;
  /** False on web / when no RevenueCat key is configured. */
  isSupported: boolean;
  /** The user has the Petwell Pro entitlement. */
  isPro: boolean;
  customerInfo: CustomerInfo | null;
  offerings: PurchasesOfferings | null;
  entitlementId: string;
  refresh: () => Promise<void>;
  purchase: (pkg: PurchasesPackage, shownTrial?: TrialEligibility) => Promise<PurchaseOutcome>;
  restore: () => Promise<PurchaseOutcome>;
  presentPaywall: (offering?: PurchasesOffering | null) => Promise<PaywallOutcome>;
  manageSubscription: () => Promise<void>;
}

const SubscriptionContext = createContext<SubscriptionContextValue | null>(null);

/**
 * Owns RevenueCat lifecycle: configure once, keep entitlement state reactive,
 * keep the RevenueCat identity in sync with Supabase auth, and mirror the Pro
 * entitlement onto the app's existing `premium` gate (RevenueCat is the source
 * of truth). Must live INSIDE PetProvider (it reads usePets()).
 */
export function SubscriptionProvider({ children }: { children: React.ReactNode }) {
  const { premium, setPremium } = usePets();

  const [ready, setReady] = useState<boolean>(false);
  const [isPro, setIsPro] = useState<boolean>(false);
  const [customerInfo, setCustomerInfo] = useState<CustomerInfo | null>(null);
  const [offerings, setOfferings] = useState<PurchasesOfferings | null>(null);

  // Configure + load initial state + subscribe to live entitlement updates.
  useEffect(() => {
    const { userId, isAnonymous } = getAuthInfo();
    subscriptionService.configure(userId && !isAnonymous ? userId : null);

    const unsubscribe = subscriptionService.addListener((snap) => {
      setIsPro(snap.isPro);
      setCustomerInfo(snap.customerInfo);
    });

    let active = true;
    (async () => {
      // Read the saved session before exposing purchases or syncing a pending code.
      const { data } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }));
      const user = data.session?.user ?? null;
      const anon = user ? (user as { is_anonymous?: boolean }).is_anonymous ?? !user.email : true;
      if (!active) return;
      await subscriptionService.identify(user?.id ?? null, anon);
      await creatorCodeService.sync().catch(() => {});
      const [snap, offs] = await Promise.all([subscriptionService.getSnapshot(), subscriptionService.getOfferings()]);
      if (!active) return;
      if ((user?.id ?? null) !== getAuthInfo().userId) {
        setReady(true);
        return;
      }
      setIsPro(snap.isPro);
      setCustomerInfo(snap.customerInfo);
      setOfferings(offs);
      setReady(true);
    })();

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  // Keep RevenueCat's identity aligned with Supabase auth (log in on real
  // sign-in so purchases follow the account across devices; log out on sign-out).
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      // The mount effect above does the first identify; only react to events that
      // actually change WHO the user is. Skip the frequent token-refresh / initial
      // events so we don't fire redundant RevenueCat network calls every refresh.
      if (event === "TOKEN_REFRESHED" || event === "INITIAL_SESSION") return;
      const user = session?.user;
      if (event === "SIGNED_OUT" || !user) {
        setIsPro(false);
        setCustomerInfo(null);
        setOfferings(null);
        subscriptionService.signOut().catch(() => {});
        return;
      }
      const anon = (user as { is_anonymous?: boolean }).is_anonymous ?? !user.email;
      setOfferings(null);
      subscriptionService
        .identify(user.id, anon)
        .then(() => {
          if (getAuthInfo().userId !== user.id) return null;
          void creatorCodeService.sync();
          return Promise.all([subscriptionService.getSnapshot(), subscriptionService.getOfferings()]);
        })
        .then((values) => {
          if (!values || getAuthInfo().userId !== user.id) return;
          const [snap, offers] = values;
          setOfferings(offers);
          setIsPro(snap.isPro);
          setCustomerInfo(snap.customerInfo);
        })
        .catch(() => {});
    });
    return () => data.subscription.unsubscribe();
  }, []);

  // Bridge the entitlement onto the existing `premium` gate, but only once
  // entitlement state has actually loaded on a supported platform — otherwise the
  // initial isPro=false would briefly clear a real subscriber's premium flag.
  useEffect(() => {
    if (ready && subscriptionService.isSupported && isPro !== premium) setPremium(isPro);
  }, [ready, isPro, premium, setPremium]);

  const refresh = useCallback(async () => {
    const {userId:before, isAnonymous} = getAuthInfo();
    if (!before || isAnonymous) return;
    if (!(await subscriptionService.getSnapshot()).customerInfo) {
      // Retry a login that failed on cold start without requiring an app restart.
      if (getAuthInfo().userId !== before) return;
      await subscriptionService.identify(before, false);
    }
    const [snap, offers] = await Promise.all([subscriptionService.getSnapshot(), subscriptionService.getOfferings()]);
    if (!before || before !== getAuthInfo().userId) return;
    setIsPro(snap.isPro);
    setCustomerInfo(snap.customerInfo);
    setOfferings(offers);
  }, []);

  useEffect(() => {
    if (!customerInfo) return;
    const active = customerInfo.entitlements.active[ENTITLEMENT_ID];
    if (!active?.isActive || active.periodType !== "TRIAL" || !active.willRenew || active.billingIssueDetectedAt) {
      void clearTrialReminder().catch(() => {});
    }
  }, [customerInfo]);

  useEffect(() => {
    if (!ready || !subscriptionService.isSupported) return;
    const listener = AppState.addEventListener("change", state => {
      if (state === "active") void refresh().catch(() => {});
    });
    return () => listener.remove();
  }, [ready, refresh]);

  const purchase = useCallback(
    async (pkg: PurchasesPackage, shownTrial?: TrialEligibility) => {
      const outcome = await subscriptionService.purchasePackage(pkg, shownTrial);
      if (outcome.ok) await refresh();
      return outcome;
    },
    [refresh],
  );

  const restore = useCallback(async () => {
    const outcome = await subscriptionService.restore();
    if (outcome.ok) await refresh();
    return outcome;
  }, [refresh]);

  const presentPaywall = useCallback(
    async (offering?: PurchasesOffering | null) => {
      const outcome = await subscriptionService.presentPaywall(offering);
      if (outcome === "purchased" || outcome === "restored") await refresh();
      return outcome;
    },
    [refresh],
  );

  const manageSubscription = useCallback(async () => {
    await subscriptionService.presentCustomerCenter();
    await refresh();
  }, [refresh]);

  const value = useMemo<SubscriptionContextValue>(
    () => ({
      ready,
      isSupported: subscriptionService.isSupported,
      isPro,
      customerInfo,
      offerings,
      entitlementId: ENTITLEMENT_ID,
      refresh,
      purchase,
      restore,
      presentPaywall,
      manageSubscription,
    }),
    [ready, isPro, customerInfo, offerings, refresh, purchase, restore, presentPaywall, manageSubscription],
  );

  return <SubscriptionContext.Provider value={value}>{children}</SubscriptionContext.Provider>;
}

export function useSubscription(): SubscriptionContextValue {
  const ctx = useContext(SubscriptionContext);
  if (!ctx) throw new Error("useSubscription must be used within a SubscriptionProvider");
  return ctx;
}
