-- Assign the new search window to every report that has yet to enter the device.
-- This can run while the WorldLab scheduler is still paused.
begin;

alter table public.explore_replay_queue
  drop constraint explore_replay_queue_search_minutes_check,
  alter column search_minutes set default (30 + floor(random() * 31)::integer);

update public.explore_replay_queue
set search_minutes = default
where admitted_at is null;

alter table public.explore_replay_queue
  add constraint explore_replay_queue_search_minutes_check check (
    search_minutes between 30 and 60
    or (admitted_at is not null and search_minutes between 10 and 29)
  );

commit;
