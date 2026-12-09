-- Apply after v138 and before enabling the Explore scheduler.
begin;

alter table public.dreamcatcher_rounds
  drop constraint dreamcatcher_rounds_search_minutes_check,
  alter column search_minutes set default (30 + floor(random() * 31)::integer);

update public.dreamcatcher_rounds
set search_minutes = default
where explore_rules = 2 and processing_started_at is null and status in ('waiting_capacity', 'queued');

alter table public.dreamcatcher_rounds
  add constraint dreamcatcher_rounds_search_minutes_check check (
    search_minutes between 10 and 60
  );

commit;
