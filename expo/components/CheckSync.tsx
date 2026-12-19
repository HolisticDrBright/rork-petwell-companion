import React, { useEffect, useState } from "react";
import { AppState, Text, View } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getUserId } from "@/lib/backend";
import { useTriage } from "@/lib/triage/store";
import { usePets } from "@/providers/PetProvider";
import { pendingFor, sendCheck, watchPending } from "@/services/pendingChecks";
import { PrimaryButton } from "./ui";
import { Fonts } from "@/constants/colors";

function usePending() {
  const { isAuthenticated } = usePets();
  const owner = isAuthenticated ? getUserId() : null;
  return useQuery({ queryKey: ["pendingChecks", owner], enabled: !!owner,
    queryFn: () => owner ? pendingFor(owner) : [], retry: 1 });
}

async function retry(owner: string, petId?: string) {
  const records = await pendingFor(owner);
  for (const record of records) {
    if (record.owner !== getUserId() || (petId && record.petId !== petId)) continue;
    const ok = await sendCheck(record);
    if (useTriage.getState().checkId === record.id) useTriage.setState({ saveFailed: !ok });
  }
}

// Retry after launch, after returning from the background and once shortly after
// each new failure. Stable IDs make concurrent manual and automatic retries safe.
export function CheckSync() {
  const { isAuthenticated } = usePets();
  const owner = isAuthenticated ? getUserId() : null;
  const client = useQueryClient();
  const failedId = useTriage(s => s.saveFailed ? s.checkId : null);
  useEffect(() => {
    if (!owner) return;
    const sync = () => { void retry(owner).catch(() => {}); };
    const stop = watchPending(() => {
      void client.invalidateQueries({ queryKey: ["pendingChecks", owner] });
      void client.invalidateQueries({ queryKey: ["symptom-checks"] });
    });
    const listener = AppState.addEventListener("change", state => { if (state === "active") sync(); });
    sync();
    return () => { stop(); listener.remove(); };
  }, [owner, client]);
  useEffect(() => {
    if (!owner || !failedId) return;
    const timer = setTimeout(() => { void retry(owner).catch(() => {}); }, 8000);
    return () => clearTimeout(timer);
  }, [owner, failedId]);
  return null;
}

export function RetryChecks({ petId }: { petId?: string }) {
  const pending = usePending();
  const [busy, setBusy] = useState(false);
  const owner = getUserId();
  const count = pending.data?.filter(c => c.owner === owner && (!petId || c.petId === petId)).length;
  if (!owner || (!count && !pending.isError)) return null;
  return <View style={{gap:8}}>
    <Text accessibilityRole="alert" style={Fonts.body}>{pending.isError ? "Couldn’t read pending checks." :
      count === 1 ? "One symptom check is waiting to sync." : count + " symptom checks are waiting to sync."}</Text>
    <PrimaryButton label={busy ? "Retrying…" : "Retry save"} disabled={busy} variant="outline" onPress={async () => {
      setBusy(true);
      try { await retry(owner, petId); } catch { /* keep the warning visible */ }
      finally { setBusy(false); void pending.refetch(); }
    }}/>
  </View>;
}
