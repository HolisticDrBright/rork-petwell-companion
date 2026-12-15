import { careScheduleService, scheduleKey } from "@/services/careScheduleService";
import { petsService } from "@/services/petsService";
import { careHold } from "@/lib/integrative/eligibility";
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
  const list=useQuery({queryKey:["review-medications",id], queryFn:()=>petsService.getMedications(id),enabled:!!id && mode==="remote"});
  const schedules=useQuery({queryKey:[...scheduleKey(id),"rules"],queryFn:()=>careScheduleService.list(id),enabled:!!id && mode==="remote"});
  const medications = mode==="remote" ? (list.data ?? []).filter(m=>!/^(stopped|discontinued|completed|inactive)$/i.test(m.status?.trim() ?? "")).map(m=>m.name) : selectedPet?.medications ?? [];
  if(mode==="remote") medications.push(...(schedules.data??[]).filter(s=>s.active && s.kind==="med").map(s=>s.title));
  const unavailable = timelineFailed || timelineLoading || (mode==="remote" && (!checks.isSuccess || !list.isSuccess || list.isFetching || !schedules.isSuccess || schedules.isFetching));
  return {alert, unavailable, medications, hold:selectedPet ? careHold({...selectedPet, medications,historyUnavailable:unavailable}) : "history" as const};
}
