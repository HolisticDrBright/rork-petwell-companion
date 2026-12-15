-- Keep older clients and their records compatible. New checks carry no probability estimate.
alter table public.triage_results
  drop constraint triage_results_confidence_check,
  add constraint triage_results_confidence_check check (confidence in ('Low','Moderate','High','Unrated'));
