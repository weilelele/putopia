-- Keep unresolved opening batches out of the shared search slot.
begin;

alter table public.dreamcatcher_rounds drop constraint dreamcatcher_rounds_status_check,
  add constraint dreamcatcher_rounds_status_check check (status in (
    'waiting_capacity','queued','processing','awaiting_assets','voting_open',
    'awaiting_initiator_feedback','settled','cancelled','input_rejected','provider_review'
  ));

alter table public.dreamcatcher_notifications drop constraint dreamcatcher_notifications_kind_check,
  add constraint dreamcatcher_notifications_kind_check check (kind in ('signals_ready','owner_reminder','search_paused'));

create function public.pause_dreamcatcher_worldlab_review(p_request uuid,p_lease uuid,p_state jsonb)
returns boolean language plpgsql security invoker set search_path=public as $$
declare q public.dreamcatcher_generation_requests; r public.dreamcatcher_rounds;
begin
  perform pg_advisory_xact_lock(770027);
  select * into q from public.dreamcatcher_generation_requests where id=p_request for update;
  if q.id is null or p_lease is null or q.worldlab_lease is distinct from p_lease
    or q.status not in ('pending','running','failed')
    or p_state->'payload' is distinct from q.worldlab_state->'payload'
    or p_state->>'batchId' is distinct from q.worldlab_state->>'batchId'
    or coalesce(p_state->>'batchId','') !~ '^bat_[0-9a-f]{12}$'
    or p_state->'receipt'->>'batchId' is distinct from p_state->>'batchId' then return false; end if;

  select * into strict r from public.dreamcatcher_rounds where id=q.round_id;
  if r.round_number<>1 or r.explore_rules<>2 or r.task_id is not null
    or r.status not in ('processing','awaiting_assets','provider_review')
    or (r.status<>'provider_review' and p_state->'receipt'->>'status' is distinct from 'needs_review')
    or not exists(select 1 from public.worlds where id=r.world_id and lifecycle_state='syncing') then return false; end if;

  update public.dreamcatcher_generation_requests set status='failed',available_at='infinity',worldlab_lease=null,
    worldlab_state=p_state||jsonb_build_object('reviewPaused',true),last_error='WorldLab operator review required' where id=q.id;
  if r.status<>'provider_review' then
    update public.dreamcatcher_rounds set status='provider_review' where id=r.id;
    update public.dreamcatcher_jobs set status='awaiting_dispatch',estimated_ready_at=null,updated_at=clock_timestamp() where id=r.job_id;
    update public.worlds set scan_until=null where id=r.world_id;
    insert into public.dreamcatcher_notifications(round_id,kind) values(r.id,'search_paused') on conflict do nothing;
  end if;
  return true;
end $$;

-- An existing provider batch is already running from the worker's perspective.
-- Keep it eligible for completion on the first successful recheck.
create or replace function public.retry_dreamcatcher_generation(p_request uuid) returns boolean
language plpgsql security invoker set search_path=public as $$
begin
  perform pg_advisory_xact_lock(770027);
  update public.dreamcatcher_generation_requests q set
    status=case when q.cosmo_request_id is null and not (q.worldlab_state ? 'batchId') then 'pending' else 'running' end,
    last_error=null,available_at=clock_timestamp(),worldlab_lease=null
    from public.dreamcatcher_rounds r, public.worlds w
    where q.id=p_request and q.round_id=r.id and r.world_id=w.id
      and (w.lifecycle_state='syncing' or (r.round_number=1 and r.opened_at is null and w.lifecycle_state in ('proposed','picked')))
      and q.status='failed' and r.status not in ('settled','cancelled')
      and (q.worldlab_lease is null or q.available_at<=clock_timestamp());
  return found;
end $$;

-- A rechecked review batch can finish off-device. Rejoin the waiting queue once
-- there are enough archived signals, without replacing the batch or active search.
create or replace function public.pace_dreamcatcher_search_previews() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if new.ready_at is not null and new.worldlab_state ? 'batchId' then
    update public.dreamcatcher_rounds
    set status='waiting_capacity', requested_at=new.ready_at, queued_at=null,
      processing_started_at=null, presentation_ready_at=null
    where id=new.round_id and explore_rules=2 and status='provider_review' and opened_at is null;
    if found then return new; end if;

    update public.dreamcatcher_rounds
    set presentation_ready_at=new.ready_at+interval '2 minutes', status='processing'
    where id=new.round_id and explore_rules=2 and opened_at is null
      and status in ('processing','awaiting_assets') and presentation_ready_at<new.ready_at+interval '2 minutes';
  end if;
  return new;
end $$;

create or replace function public.claim_dreamcatcher_notification() returns jsonb
language plpgsql security invoker set search_path=public as $$
declare n public.dreamcatcher_notifications; r public.dreamcatcher_rounds; w public.worlds;
begin
  perform pg_advisory_xact_lock(770027);
  update public.dreamcatcher_notifications x set status='cancelled',lease_token=null from public.dreamcatcher_rounds y,public.worlds z
    where x.round_id=y.id and z.id=y.world_id and x.status in ('pending','sending')
    and (z.lifecycle_state<>'syncing'
      or (y.explore_rules=1 and exists(select 1 from public.explore_replay_queue q where q.world_id=y.world_id))
      or (x.kind='signals_ready' and (y.status<>'voting_open' or y.closes_at<=clock_timestamp()))
      or (x.kind='owner_reminder' and y.status<>'awaiting_initiator_feedback')
      or (x.kind='search_paused' and (y.status<>'provider_review' or z.submitted_by is distinct from y.initiator_id)));
  update public.dreamcatcher_notifications set status='failed',lease_token=null,last_error='Delivery lease expired'
    where status='sending' and lease_until<clock_timestamp() and attempt>=3;
  select * into n from public.dreamcatcher_notifications where attempt<3 and
    ((status='pending' and available_at<=clock_timestamp()) or (status='sending' and lease_until<clock_timestamp()))
    order by available_at,round_id limit 1 for update skip locked;
  if n.round_id is null then return null; end if;
  update public.dreamcatcher_notifications set status='sending',attempt=attempt+1,lease_token=gen_random_uuid(),lease_until=clock_timestamp()+interval '5 minutes'
    where round_id=n.round_id and kind=n.kind returning * into n;
  select * into strict r from public.dreamcatcher_rounds where id=n.round_id;
  select * into strict w from public.worlds where id=r.world_id;
  return jsonb_build_object('roundId',r.id,'kind',n.kind,'taskId',r.task_id,'worldId',r.world_id,'worldName',w.name,'arrayName',(select name from public.dreamcatchers where id=r.dreamcatcher_id),'roundNumber',r.round_number,'initiatorId',r.initiator_id,'closesAt',r.closes_at,'leaseToken',n.lease_token);
end $$;

revoke all on function public.pause_dreamcatcher_worldlab_review(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.pause_dreamcatcher_worldlab_review(uuid,uuid,jsonb) to service_role;

notify pgrst, 'reload schema';
commit;
