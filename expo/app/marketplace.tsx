import { useCareWarning } from "@/hooks/useCareWarning";
import { CarePause } from "@/components/CarePause";
import { Link, Stack } from "expo-router";
import { BadgeCheck, ExternalLink, FlaskConical, Scale, ShieldAlert, ShieldCheck, ShoppingBag } from "lucide-react-native";
import React, { useEffect, useMemo, useState } from "react";
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { Card, LoadFailed } from "@/components/ui";
import { NoPetSelected } from "@/components/NoPetSelected";
import { EvidenceBadge, ScreenHeader } from "@/components/integrative";
import Colors, { Fonts, Radius, Space } from "@/constants/colors";
import { shoppingLink } from "@/lib/integrative/shopping";
import { AffiliateDisclosure } from "@/components/AffiliateDisclosure";
import { SavePick } from "@/components/SavePick";
import { GRADED_PRODUCTS } from "@/lib/protocols/productCatalog";
import { ACTION_LABEL, type ProductAction } from "@/lib/protocols/productSafety";
import { checkProductSafety } from "@/lib/protocols/productSafety";
import {
  MARKETPLACE_STATUS,
  MARKETPLACE_STATUS_LIVE,
  PRODUCT_CATEGORIES,
  notRecommendedIn,
  rankProducts,
  type MarketplaceProduct,
  type ProductCategory,
} from "@/lib/integrative/marketplace";
import { isSupabaseConfigured } from "@/lib/supabase";
import { marketplaceService } from "@/services/marketplaceService";
import { usePets } from "@/providers/PetProvider";

export default function MarketplaceScreen() {
  const { selectedPet, mode } = usePets();
  const care = useCareWarning();
  const [linkError,setLinkError]=useState(false);
  const [comparison, setComparison] = useState<string[]>([]);
  useEffect(()=>setComparison([]),[selectedPet?.id]);
  const [category, setCategory] = useState<ProductCategory>("food");
  const [liveCatalog, setLiveCatalog] = useState<MarketplaceProduct[] | null>(null);
  const [catalogFailed, setCatalogFailed] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  // A restored session can arrive after the first render. Never substitute
  // example products for an authenticated owner’s failed or empty catalog.
  useEffect(() => {
    if (!isSupabaseConfigured || mode !== "remote") return;
    setLiveCatalog(null);
    let alive = true;
    setCatalogFailed(false);
    marketplaceService
      .listCatalog()
      .then((products) => {
        if (alive) setLiveCatalog(products);
      })
      .catch(() => {
        if (alive) setCatalogFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [reloadKey,mode]);

  const isLive = mode==="remote" && liveCatalog!==null;
  const catalog=mode==="remote" ? liveCatalog : undefined;
  const ranked = useMemo(
    () => (selectedPet ? rankProducts(category, selectedPet, catalog ?? undefined) : []),
    [category, selectedPet, catalog],
  );
  // Products Petwell argues against are kept OUT of the ranking and listed
  // separately with the reason — someone looking for colloidal silver should
  // find out why we don't recommend it rather than find nothing.
  const notRecommended = useMemo(
    () => notRecommendedIn(category, catalog ?? undefined),
    [category, catalog],
  );

  // The ranking is about merit; this is about THIS pet. Every ranked product is
  // run through the product safety rules, so a cat is never offered a tea-tree
  // product here any more than it would be inside a protocol — and if a rule
  // says the pet needs a vet now, that replaces the shelf.
  const { safeRanked, emergency, notesById, actions } = useMemo(() => {
    const actions:Record<string,ProductAction> = {};
    const notes: Record<string, { ruleId: number; copy: string }[]> = {};
    let emergencyCopy: string | null = null;
    const kept = ranked.filter((r) => {
      if (!selectedPet) return true;
      const verdict = checkProductSafety(
        {
          name: r.product.name,
          safetyRuleIds: r.product.safetyRuleIds,
          ailments: r.product.fitTags,
          species: r.product.species === "both" ? ["dog", "cat"] : [r.product.species],
        },
        r.product.appAction ?? "info_only",
        {
          name: selectedPet.name,
          species: selectedPet.species,
          sex: selectedPet.sex,
          ageYears: selectedPet.ageYears,
          conditions: selectedPet.conditions,
          currentSigns: [selectedPet.statusNote, selectedPet.recentChange, selectedPet.riskWatch].filter(Boolean),
        },
      );
      actions[r.product.id]=verdict.action;
      if (verdict.emergency && verdict.emergencyCopy) emergencyCopy = verdict.emergencyCopy;
      if (verdict.notes.length) notes[r.product.id] = verdict.notes.map((n) => ({ ruleId: n.ruleId, copy: n.copy }));
      return verdict.action !== "avoid";
    });
    return { safeRanked: emergencyCopy ? [] : kept, actions, emergency: emergencyCopy, notesById: notes };
  }, [ranked, selectedPet]);

  const comparing = safeRanked.filter(r=>comparison.includes(r.product.id));
  if (!selectedPet) return <NoPetSelected />;
  if (care.alert || care.unavailable) return <CarePause label={care.alert} />;
  if (care.hold) return <CarePause allergy={care.hold==="allergy"} medication={care.hold==="medication"} />;

  if(mode==="remote" && !isLive) return <View style={[styles.container,{padding:Space.md,gap:15}]}>
    <Stack.Screen options={{headerShown:true,title:"Trusted picks"}}/>
    {catalogFailed ? <LoadFailed title="Couldn’t load products" subtitle="We couldn't reach the reviewed catalog. Check your connection and try again." onRetry={() => setReloadKey(k=>k+1)}/> : <Text style={Fonts.body}>Loading the reviewed catalog…</Text>}
  </View>;
  return (
    <View style={styles.container}>
      <Stack.Screen options={{ headerShown: false }} />
      <ScreenHeader title="Trusted picks" subtitle="Compare ingredients and research for your pet" />
      <ScrollView contentContainerStyle={{ padding: Space.md, paddingBottom: 60 }} showsVerticalScrollIndicator={false}>
        {!emergency && <Link href="/shopping-guide" style={{...Fonts.h3, padding:16, backgroundColor:Colors.teal100, borderRadius:14, marginBottom:12}}>
          Shop by concern · My list &amp; follow-ups →
        </Link>}
        {/* Trust banner */}
        <Card style={styles.trustCard}>
          <ShieldCheck size={18} color={Colors.teal700} />
          <View style={{ flex: 1 }}>
            <View style={styles.previewPill}>
              <Text style={styles.previewPillText}>{isLive ? MARKETPLACE_STATUS_LIVE : MARKETPLACE_STATUS}</Text>
            </View>
            <Text style={styles.trustText}>
              Rankings use available information about pet fit, ingredient transparency, recalls and lab testing.
              Review the evidence for each item and ask your vet what fits your pet.
            </Text>
          </View>
        </Card>

        {linkError && <Text accessibilityRole="alert" style={Fonts.body}>Couldn’t open that store. Please try again later.</Text>}
        {/* Category chips */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8, paddingRight: Space.md }}
          style={{ marginTop: Space.md, marginBottom: Space.sm }}
        >
          {PRODUCT_CATEGORIES.map((c) => {
            const active = c.id === category;
            return (
              <Pressable
                key={c.id}
                onPress={() => {setCategory(c.id); setComparison([]);}}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{c.label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {emergency ? (
          <View style={styles.emergencyBanner}>
            <ShieldAlert size={20} color="#fff" />
            <Text style={styles.emergencyBannerText}>{emergency}</Text>
          </View>
        ) : null}

        {comparing.length>0 && <Card style={styles.productCard}>
          <Text style={Fonts.h3}>Compare for {selectedPet.name}</Text>
          {comparing.length===1 && <Text style={Fonts.bodySoft}>Choose one more item from this category.</Text>}
          {comparing.map(({product:p,whyRanked})=>{
            const price=GRADED_PRODUCTS.find(g=>g.url===p.productUrl)?.priceUsd;
            return <View key={p.id} style={styles.trustMeta}>
              <Text style={styles.prodName}>{p.name}</Text>
              <Text style={styles.prodBrand}>{ACTION_LABEL[actions[p.id]]} · Evidence {p.evidence}</Text>
              <Text style={Fonts.small}>Ingredients {p.ingredientQuality}/5 · Transparency {p.transparency}/5</Text>
              <Text style={Fonts.small}>{isLive && p.labTested ? "Testing reported" : "Testing unconfirmed"} · Batch certificate unverified</Text>
              <Text style={Fonts.small}>{price!=null ? "$"+price.toFixed(2)+" when reviewed" : "Price unavailable"}</Text>
              <Text style={Fonts.small}>{whyRanked.join(" ")}</Text>
              {notesById[p.id]?.map(n=><Text key={n.ruleId} style={styles.safetyNote}>{n.copy}</Text>)}
            </View>;
          })}
          <Pressable style={styles.linkBtn} accessibilityRole="button" onPress={()=>setComparison([])}><Text style={styles.linkBtnText}>Clear comparison</Text></Pressable>
        </Card>}
        {safeRanked.map((r, idx) => (
          <Card key={r.product.id} style={[styles.productCard, !r.speciesSafe && styles.dimCard]}>
            <View style={styles.prodHead}>
              <View style={styles.rankBadge}>
                <Text style={styles.rankText}>{idx + 1}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.prodName}>{r.product.name}</Text>
                <Text style={styles.prodBrand}>{r.product.brand}</Text>
                <Text style={styles.prodBlurb}>{r.product.blurb}</Text>
              </View>
            </View>

            <View style={styles.badgeRow}>
              <EvidenceBadge grade={r.product.evidence} />
              {isLive && r.product.labTested ? (
                <View style={styles.labBadge}>
                  <FlaskConical size={11} color={Colors.teal700} />
                  <Text style={styles.labText}>Testing reported</Text>
                </View>
              ) : null}
              {isLive && r.product.nascSeal ? (
                <View style={styles.labBadge}>
                  <ShieldCheck size={11} color={Colors.teal700} />
                  <Text style={styles.labText}>NASC seal</Text>
                </View>
              ) : null}
              {r.product.transparency >= 5 ? (
                <View style={styles.labBadge}>
                  <BadgeCheck size={11} color={Colors.teal700} />
                  <Text style={styles.labText}>Transparent</Text>
                </View>
              ) : null}
            </View>

            {!r.speciesSafe ? (
              <View style={styles.speciesWarn}>
                <Text style={styles.speciesWarnText}>Not formulated for {selectedPet.species}s — check with your vet.</Text>
              </View>
            ) : null}

            <Text style={styles.prodBrand}>{ACTION_LABEL[actions[r.product.id]]}</Text>
            <Pressable accessibilityRole="checkbox" accessibilityState={{checked: comparison.includes(r.product.id)}}
              accessibilityLabel={"Compare "+r.product.name}
              onPress={()=>setComparison(prev=>prev.includes(r.product.id) ? prev.filter(id=>id!==r.product.id) : [...prev.slice(-1),r.product.id])}
              style={styles.linkBtn}>
              <Text style={styles.linkBtnText}>{comparison.includes(r.product.id) ? "Remove from comparison" : comparison.length===2 ? "Replace first selection" : "Compare"}</Text>
            </Pressable>
            <View style={styles.trustMeta}>
              <Text style={styles.trustMetaLine}>
                Source · {r.product.sourceUrl ? r.product.sourceUrl : "not linked in this research preview"}
              </Text>
              {r.product.recallNote ? (
                <Text style={[styles.trustMetaLine, { color: Colors.amber600 }]}>Recall note: {r.product.recallNote}</Text>
              ) : (
                <Text style={styles.trustMetaLine}>Recall history not verified</Text>
              )}
              <Text style={styles.trustMetaLine}>Criteria last reviewed: {r.product.lastReviewed}</Text>
            </View>

            <View style={styles.whyBox}>
              <Text style={styles.whyTitle}>Review criteria</Text>
              {r.whyRanked.map((w, i) => (
                <View key={i} style={styles.whyRow}>
                  <Scale size={12} color={Colors.inkFaint} style={{ marginTop: 3 }} />
                  <Text style={styles.whyText}>{w}</Text>
                </View>
              ))}
            </View>

            {(notesById[r.product.id] ?? []).map((n) => (
              <Text key={`${r.product.id}-${n.ruleId}`} style={styles.safetyNote}>
                {n.copy}
              </Text>
            ))}

            {(() => {
              const offer = shoppingLink(r.product.productUrl,actions[r.product.id],r.product.retailerFallbackUrl);
              if (!offer || !r.speciesSafe) return null;
              const {url:link,affiliate:isAffiliate}=offer;
              return (
                <><Pressable
                  onPress={() => {setLinkError(false); void Linking.openURL(link).catch(()=>setLinkError(true));}}
                  accessibilityRole="link"
                  style={styles.linkBtn}
                >
                  <ExternalLink size={13} color={Colors.teal700} />
                  <Text style={styles.linkBtnText}>View at {r.product.brand}</Text>
                  {isAffiliate ? <Text style={styles.affiliateTag}>affiliate link</Text> : null}
                </Pressable>{offer.discount && <Text selectable style={Fonts.body}>Verified code {offer.discount.code} · {offer.discount.terms}</Text>}
                {isAffiliate && <AffiliateDisclosure />}<SavePick page={r.product.productUrl}/></>
              );
            })()}
          </Card>
        ))}

        {notRecommended.length > 0 ? (
          <View style={{ marginTop: Space.md, gap: Space.sm }}>
            <Text style={styles.notRecHeading}>Sold for this, but we don&apos;t recommend it</Text>
            {notRecommended.map((p) => (
              <Card key={p.id} style={styles.notRecCard}>
                <Text style={styles.notRecName}>{p.name}</Text>
                <Text style={styles.notRecBrand}>{p.brand}</Text>
                <Text style={styles.notRecWhy}>{p.blurb}</Text>
              </Card>
            ))}
          </View>
        ) : null}

        {!emergency && safeRanked.length === 0 ? (
          <Card style={{ marginTop: Space.sm }}>
            <Text style={styles.placeholderText}>No reviewed products in this category yet.</Text>
          </Card>
        ) : null}

        {/* Buying context + affiliate disclosure */}
        <View style={{ marginTop: Space.md, gap: Space.sm }}>
          <View style={styles.placeholderRow}>
            <ShoppingBag size={15} color={Colors.inkFaint} />
            <Text style={styles.placeholderText}>
              {isLive
                ? "Links open a seller’s product page — Petwell doesn't sell or fulfill anything. Prices and availability can change. Check with your vet before buying."
                : "Shopping isn't connected — this is a research preview of ranking criteria, not endorsements or buy links. Ask your vet about any category before buying."}
            </Text>
          </View>
          <AffiliateDisclosure />
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.cream },
  trustCard: { flexDirection: "row", gap: 10, alignItems: "flex-start", backgroundColor: Colors.teal50 },
  trustText: { ...Fonts.small, color: Colors.teal900, flex: 1, lineHeight: 18 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: Radius.pill,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.hairline,
  },
  chipActive: { backgroundColor: Colors.teal800, borderColor: Colors.teal800 },
  chipText: { ...Fonts.small, color: Colors.inkSoft, fontWeight: "700" },
  chipTextActive: { color: "#fff" },
  productCard: { gap: 10, marginBottom: Space.sm },
  dimCard: { opacity: 0.7 },
  prodHead: { flexDirection: "row", gap: 10, alignItems: "flex-start" },
  rankBadge: { width: 26, height: 26, borderRadius: 13, backgroundColor: Colors.teal50, alignItems: "center", justifyContent: "center" },
  rankText: { ...Fonts.small, color: Colors.teal700, fontWeight: "800" },
  prodName: { ...Fonts.h3, fontSize: 15 },
  prodBrand: { ...Fonts.tiny, color: Colors.teal700, marginTop: 1, letterSpacing: 0.2 },
  prodBlurb: { ...Fonts.small, color: Colors.inkSoft, marginTop: 2, lineHeight: 18 },
  trustMeta: { backgroundColor: Colors.cream, borderRadius: Radius.sm, padding: 10, gap: 2 },
  trustMetaLine: { ...Fonts.tiny, color: Colors.inkSoft, lineHeight: 16 },
  previewPill: {
    alignSelf: "flex-start",
    backgroundColor: Colors.teal100,
    borderRadius: Radius.pill,
    paddingHorizontal: 9,
    paddingVertical: 3,
    marginBottom: 6,
  },
  previewPillText: { fontSize: 10.5, fontWeight: "800", color: Colors.teal800, letterSpacing: 0.4 },
  badgeRow: { flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" },
  labBadge: { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: Colors.teal50, paddingHorizontal: 8, paddingVertical: 3, borderRadius: Radius.pill },
  labText: { fontSize: 10.5, fontWeight: "800", color: Colors.teal700 },
  speciesWarn: { backgroundColor: Colors.amber100, borderRadius: Radius.sm, padding: 8 },
  speciesWarnText: { ...Fonts.small, color: Colors.amber600, fontWeight: "700" },
  whyBox: { backgroundColor: Colors.cream, borderRadius: Radius.md, padding: 12, gap: 4 },
  whyTitle: { ...Fonts.tiny, color: Colors.inkFaint, letterSpacing: 0.5, marginBottom: 2 },
  whyRow: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  whyText: { ...Fonts.small, color: Colors.inkSoft, flex: 1, lineHeight: 18 },
  placeholderRow: { flexDirection: "row", gap: 8, alignItems: "center" },
  emergencyBanner: {
    flexDirection: "row",
    gap: 10,
    alignItems: "flex-start",
    backgroundColor: Colors.red600,
    borderRadius: Radius.md,
    padding: Space.md,
    marginBottom: Space.sm,
  },
  emergencyBannerText: { ...Fonts.body, color: "#fff", fontWeight: "700", flex: 1, lineHeight: 21 },
  safetyNote: { ...Fonts.small, color: Colors.amber600, lineHeight: 18, marginTop: 4 },
  notRecHeading: { ...Fonts.h3, color: Colors.red600 },
  notRecCard: { borderWidth: 1, borderColor: Colors.red100, gap: 4 },
  notRecName: { ...Fonts.h3 },
  notRecBrand: { ...Fonts.small, color: Colors.inkFaint },
  notRecWhy: { ...Fonts.body, lineHeight: 21, marginTop: 2 },
  placeholderText: { ...Fonts.small, color: Colors.inkFaint, flex: 1, lineHeight: 18 },
  linkBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
    backgroundColor: Colors.teal50,
    borderRadius: Radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  linkBtnText: { ...Fonts.small, color: Colors.teal700, fontWeight: "800" },
  affiliateTag: { fontSize: 10, fontWeight: "700", color: Colors.inkFaint, fontStyle: "italic" },
});
