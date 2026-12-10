-- Undo supabase/explore_queue_curation_2026_12.sql from its backup tables.
-- Reports admitted to the device since then stay admitted.
begin;

select pg_advisory_xact_lock(770027);

insert into public.explore_replay_queue
  select * from public.explore_queue_curation_2026_12_queue b
  where b.world_id in ('PROP-MQN397HM', 'PROP-MQUP57U6', 'PROP-MUQKK0PO', 'PROP-MUSXXZXO', 'PROP-MVCXSUHG', 'PROP-MW8WHDA5', 'PROP-MWEFUE0H', 'PROP-MWPBDBXX', 'PROP-MWPXLIE4', 'PROP-MTKQR645', 'PROP-MVUYDA7I', 'PROP-MWV15DKL')
    and not exists (select 1 from public.explore_replay_queue q where q.world_id = b.world_id);
update public.explore_replay_queue set queue_rank = null, curated_highlight = false where admitted_at is null;
update public.dreamcatcher_jobs j set status = b.status, updated_at = b.updated_at
  from public.explore_queue_curation_2026_12_jobs b where j.id = b.id and j.status = 'withdrawn';
update public.dreamcatcher_rounds r set status = b.status
  from public.explore_queue_curation_2026_12_rounds b where r.id = b.id and r.status = 'cancelled';
update public.dreamcatcher_generation_requests q set status = b.status
  from public.explore_queue_curation_2026_12_requests b where q.id = b.id and q.status = 'cancelled';

drop table public.explore_queue_curation_2026_12_queue, public.explore_queue_curation_2026_12_jobs,
  public.explore_queue_curation_2026_12_rounds, public.explore_queue_curation_2026_12_requests;

commit;
