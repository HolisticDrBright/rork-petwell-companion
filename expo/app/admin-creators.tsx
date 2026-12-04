import { Stack } from "expo-router";
import { ChevronLeft, ChevronRight, ShieldCheck } from "lucide-react-native";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import { FormScrollView } from "@/components/FormScrollView";
import { Card, PrimaryButton } from "@/components/ui";
import Colors, { Fonts, Radius, Space } from "@/constants/colors";
import { isCurrentUserAdmin } from "@/lib/backend";
import {
  isQuarterSettled,
  longDate,
  payoutCsv,
  payoutTotals,
  quarterLabel,
  quarterSettlesOn,
  quarterStartOf,
  shiftQuarter,
  usd,
  type PartnerRow,
  type PayoutRow,
} from "@/lib/creatorPayout";
import { isNotOnServer } from "@/lib/dataExport";
import { exportCsv } from "@/lib/report/export";
import { isSupabaseConfigured } from "@/lib/supabase";
import { creatorPayoutService } from "@/services/creatorPayoutService";

type ScreenState = "loading" | "no-backend" | "not-admin" | "not-on-server" | "failed" | "ready";

/**
 * What each creator is owed, one quarter at a time.
 *
 * The database works every figure out and refuses anyone who is not an admin
 * (private.creator_payouts). This screen only shows the statement and exports
 * it. Creators themselves are added and retired in the database for now:
 * docs/CREATOR_CODES.md has the SQL.
 */
export default function AdminCreatorsScreen() {
  const [state, setState] = useState<ScreenState>("loading");
  const [quarter, setQuarter] = useState<string>(() => quarterStartOf(new Date()));
  const [rows, setRows] = useState<PayoutRow[]>([]);
  const [partners, setPartners] = useState<PartnerRow[]>([]);
  const [readAt, setReadAt] = useState<Date>(() => new Date());
  const [exportNote, setExportNote] = useState<string | null>(null);
  const [exporting, setExporting] = useState<boolean>(false);
  const turn = useRef<number>(0);

  const load = useCallback(async (quarterStart: string) => {
    const mine = ++turn.current;
    setState("loading");
    setExportNote(null);
    try {
      if (!isSupabaseConfigured) return setState("no-backend");
      if (!(await isCurrentUserAdmin())) return mine === turn.current && setState("not-admin");
      const [statement, creators] = await Promise.all([creatorPayoutService.statement(quarterStart), creatorPayoutService.partners()]);
      // Only the quarter now on screen may fill it: an answer for one that was stepped past is dropped.
      if (mine !== turn.current) return;
      setRows(statement);
      setPartners(creators);
      setReadAt(new Date());
      setState("ready");
    } catch (error) {
      if (mine === turn.current) setState(isNotOnServer(error) ? "not-on-server" : "failed");
    }
  }, []);

  useEffect(() => { void load(quarter); }, [load, quarter]);

  const currentQuarter = quarterStartOf(readAt);
  const step = (quarters: number) => {
    const next = shiftQuarter(quarter, quarters);
    if (next && next <= quarterStartOf(new Date())) setQuarter(next);
  };

  const totals = useMemo(() => payoutTotals(rows), [rows]);
  const accountsByCode = useMemo(() => new Map(partners.map(partner => [partner.code, partner.accounts])), [partners]);
  const longestHold = rows.reduce((longest, row) => Math.max(longest, row.includedHoldDays), 0);
  const settlesOn = quarterSettlesOn(quarter, longestHold);
  const settled = isQuarterSettled(quarter, longestHold, readAt);

  const exportStatement = async () => {
    if (exporting) return;
    setExporting(true);
    setExportNote(null);
    try {
      const method = await exportCsv(payoutCsv(quarter, readAt.toISOString(), rows), `petwell-creator-payouts-${quarter}.csv`);
      setExportNote(method === "none" ? "The statement was read, but the file could not be made on this device. Try again." : null);
    } finally {
      setExporting(false);
    }
  };

  return (
    <View style={styles.container}>
      <Stack.Screen options={{ title: "Creator payouts" }} />
      <FormScrollView contentContainerStyle={{ padding: Space.md, paddingBottom: 50 }}>
        {state === "no-backend" ? (
          <Card>
            <Text style={styles.msg}>Admin tools require the Supabase backend. This build is in local mode.</Text>
          </Card>
        ) : state === "not-admin" ? (
          <Card style={{ gap: 8 }}>
            <ShieldCheck size={22} color={Colors.teal700} />
            <Text style={styles.msg}>This area is for Petwell admins only.</Text>
            <Text style={styles.sub}>Access is enforced by the database on your account.</Text>
          </Card>
        ) : state === "not-on-server" ? (
          <Card style={{ gap: 8 }}>
            <Text style={styles.msg}>Creator codes are not set up on this server yet.</Text>
            <Text style={styles.sub}>The database update that adds them has not been applied. The steps are in docs/CREATOR_CODES.md.</Text>
          </Card>
        ) : (
          <>
            <Card style={{ gap: 10 }}>
              <View style={styles.quarterRow}>
                <Pressable
                  onPress={() => step(-1)}
                  accessibilityRole="button"
                  accessibilityLabel="Earlier quarter"
                  hitSlop={8}
                  style={({ pressed }) => [styles.stepButton, pressed && { opacity: 0.7 }]}
                >
                  <ChevronLeft size={20} color={Colors.teal700} />
                </Pressable>
                <Text accessibilityRole="header" style={styles.quarter}>{quarterLabel(quarter)}</Text>
                <Pressable
                  onPress={() => step(1)}
                  disabled={quarter >= currentQuarter}
                  accessibilityRole="button"
                  accessibilityLabel="Later quarter"
                  accessibilityState={{ disabled: quarter >= currentQuarter }}
                  hitSlop={8}
                  style={({ pressed }) => [styles.stepButton, (pressed || quarter >= currentQuarter) && { opacity: 0.35 }]}
                >
                  <ChevronRight size={20} color={Colors.teal700} />
                </Pressable>
              </View>
              {state === "ready" && settlesOn ? (
                <Text style={styles.sub}>
                  {settled
                    ? `Hold ended on ${longDate(settlesOn)}. Reconcile the statement with store reports before paying.`
                    : `The quarter remains on hold through ${longDate(settlesOn)}.`}
                </Text>
              ) : null}
            </Card>

            {state === "loading" ? (
              <ActivityIndicator color={Colors.teal700} style={{ marginTop: 40 }} />
            ) : state === "failed" ? (
              <Card style={styles.block}>
                <Text accessibilityRole="alert" style={styles.msg}>Couldn’t load the statement. Check your connection.</Text>
                <PrimaryButton label="Try again" variant="outline" onPress={() => { void load(quarter); }} />
              </Card>
            ) : (
              <>
                <Card style={styles.block}>
                  <Figure label="Positive balances, all creators" value={usd(totals.positiveBalanceUsd)} strong />
                  <Figure label="On hold, all creators" value={usd(totals.heldUsd)} last />
                </Card>

                {totals.unpricedPayments > 0 ? (
                  <Card style={[styles.block, styles.warn]}>
                    <Text style={styles.msg}>
                      {totals.unpricedPayments === 1 ? "1 payment has" : `${totals.unpricedPayments} payments have`} no proceeds on file.
                    </Text>
                    <Text style={styles.sub}>
                      The store did not report what it kept, so nothing is owed on {totals.unpricedPayments === 1 ? "it" : "them"} yet. Fill the figure in from the store’s own report: the steps are in docs/CREATOR_CODES.md.
                    </Text>
                  </Card>
                ) : null}
                {totals.unmatchedAdjustments > 0 ? (
                  <Card style={[styles.block, styles.warn]}>
                    <Text accessibilityRole="alert" style={styles.msg}>A store adjustment is missing its original payment.</Text>
                    <Text style={styles.sub}>Reconcile the missing payments before issuing a payout.</Text>
                  </Card>
                ) : null}

                {rows.length === 0 ? (
                  <Card style={styles.block}>
                    <Text style={styles.msg}>No creators yet.</Text>
                    <Text style={styles.sub}>A creator and their code are added in the database. The steps are in docs/CREATOR_CODES.md.</Text>
                  </Card>
                ) : rows.map(row => (
                  <Card key={row.code} style={styles.block}>
                    <View style={styles.creatorHead}>
                      <Text style={styles.creatorName}>{row.name}</Text>
                      <Text style={styles.code}>{row.code}</Text>
                    </View>
                    <Text style={styles.sub}>
                      New referrals earn {row.sharePercent}% of proceeds for {row.termMonths} months, with a {row.holdDays}-day hold.
                      {row.active ? "" : " Retired: the code takes no new accounts."}
                    </Text>
                    <Figure label="Quarter commission" value={usd(row.payableUsd)} />
                    <Figure label="Prior balance" value={usd(row.priorBalanceUsd)} />
                    <Figure label="Payout recorded this quarter" value={usd(row.paidUsd)} />
                    <Figure
                      label={row.balanceUsd < 0 ? "Offset against future earnings" : "Remaining balance"}
                      value={usd(Math.abs(row.balanceUsd))}
                      strong
                    />
                    <Figure label="On hold" value={usd(row.heldUsd)} />
                    <Figure label="Paying subscribers this quarter" value={String(row.subscribers)} />
                    <Figure label="Payments" value={usd(row.paymentsUsd)} />
                    <Figure label="Refunds" value={usd(row.refundsUsd)} />
                    <Figure label="Refunds reversed" value={usd(row.refundsReversedUsd)} />
                    <Figure label="Accounts that entered this code" value={String(accountsByCode.get(row.code) ?? 0)} last={row.unpricedPayments === 0} />
                    {row.unpricedPayments > 0 ? <Figure label="Payments with no proceeds on file" value={String(row.unpricedPayments)} last /> : null}
                  </Card>
                ))}

                {rows.length > 0 ? (
                  <PrimaryButton
                    label={exporting ? "Preparing…" : "Export this quarter (.csv)"}
                    variant="outline"
                    disabled={exporting}
                    onPress={() => { void exportStatement(); }}
                    style={{ marginTop: Space.md }}
                  />
                ) : null}
                {exportNote ? <Text accessibilityRole="alert" style={[styles.sub, { color: Colors.red600, marginTop: 8 }]}>{exportNote}</Text> : null}

                <Text style={[styles.sub, { marginTop: Space.lg }]}>
                  The balance includes settled commission, prior balances and recorded payouts. Refund debits carry forward against future earnings. Amounts are in US dollars and quarters use UTC.
                </Text>
              </>
            )}
          </>
        )}
      </FormScrollView>
    </View>
  );
}

function Figure({ label, value, strong, last }: { label: string; value: string; strong?: boolean; last?: boolean }) {
  return (
    <View style={[styles.figure, !last && styles.figureBorder]}>
      <Text style={styles.figureLabel}>{label}</Text>
      <Text style={[styles.figureValue, strong && { color: Colors.teal700 }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.cream },
  block: { gap: 4, marginTop: Space.md },
  warn: { borderWidth: 1, borderColor: Colors.amber600 },
  msg: { ...Fonts.body, color: Colors.ink, lineHeight: 21 },
  sub: { ...Fonts.small, color: Colors.inkSoft, lineHeight: 18 },
  quarterRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  quarter: { ...Fonts.h3, flex: 1, textAlign: "center" },
  stepButton: { width: 40, height: 40, borderRadius: Radius.pill, alignItems: "center", justifyContent: "center", backgroundColor: Colors.teal50 },
  creatorHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  creatorName: { ...Fonts.h3, flex: 1 },
  code: { ...Fonts.tiny, color: Colors.teal700, letterSpacing: 0.8 },
  figure: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 10, gap: 12 },
  figureBorder: { borderBottomWidth: 1, borderBottomColor: Colors.hairline },
  figureLabel: { ...Fonts.small, color: Colors.inkSoft, flex: 1 },
  figureValue: { ...Fonts.h3, fontSize: 16, color: Colors.ink },
});
