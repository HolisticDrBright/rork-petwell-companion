import { useQuery } from "@tanstack/react-query";
import { usePets } from "@/providers/PetProvider";
import { currentWarnings } from "@/lib/safetySignals";
import { useTriage } from "@/lib/triage/store";
import { triageService } from "@/services/triageService";
import { OPEN_WATCH_DAYS } from "@/lib/home/statusLine";
export function useCareWarning() {
  const {selectedPet, timeline, timelineFailed, timelineLoading, todayIso,mode} = usePets();
  const id = selectedPet?.id ?? "";
  const since = new Date(todayIso+"T00:00:00");
  since.setDate(since.getDate()-OPEN_WATCH_DAYS);
  const from=since.toISOString();
  const current=useTriage(s=>s.outcomePetId===id && s.outcome?.urgency==="red");
  const checks=useQuery({queryKey:["symptom-checks",id,from],queryFn:()=>triageService.recentChecks(id,from),enabled:!!id && mode==="remote"});
  const alert=currentWarnings(timeline,todayIso)[0]?.label ?? (current || checks.data?.some(e=>e.urgency==="red") ? "Recent emergency check" : undefined);
  return {alert, unavailable:timelineFailed || timelineLoading || (mode==="remote" && !checks.isSuccess)};
}
