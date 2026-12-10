-- Curated Explore queue: an explicit rank for pending reports, with one highlight every
-- seven positions. A new report waits behind the next pending highlight instead of
-- jumping to the head. Without ranks the order is unchanged (new reports, then arrival).
-- Requires schema_v148. Run before deploying the application.
begin;

select pg_advisory_xact_lock(770027);

alter table public.explore_replay_queue
  add column queue_rank integer,
  add column curated_highlight boolean not null default false;

drop index public.explore_replay_queue_pending;
create index explore_replay_queue_pending
  on public.explore_replay_queue(queue_rank,priority_report desc,submitted_at,world_id) where admitted_at is null;

-- Curated ranks are spaced 1000 apart. A new report takes the next free rank after the
-- next pending highlight, so several new reports keep their arrival order. With no
-- highlight left it goes to the front, still in arrival order; with no ranks at all it
-- stays unranked and the legacy order (new reports first) applies.
create or replace function public.explore_rank_for_new_report() returns integer
language plpgsql security invoker set search_path=public as $$
declare anchor integer; next_rank integer;
begin
  select min(queue_rank) into anchor from public.explore_replay_queue
    where admitted_at is null and curated_highlight;
  if anchor is null then
    select min(queue_rank) - 1000 into anchor from public.explore_replay_queue
      where admitted_at is null and not priority_report;
    if anchor is null then return null; end if;
  end if;
  select coalesce(max(queue_rank), anchor) + 1 into next_rank from public.explore_replay_queue
    where admitted_at is null and priority_report and queue_rank > anchor and queue_rank < anchor + 1000;
  return least(next_rank, anchor + 999);
end $$;
revoke all on function public.explore_rank_for_new_report() from public,anon,authenticated;

create or replace function public.stage_registered_parallax_observation(p_user uuid,p_name text,p_description text,p_key uuid)
returns text language plpgsql security invoker set search_path=public as $$
declare room public.dreamcatchers; person public.voyager_profiles; wid text;
begin
  perform pg_advisory_xact_lock(770027);
  select world_id into wid from public.dreamcatcher_submissions where user_id=p_user and submission_key=p_key;
  if wid is not null then return wid; end if;

  select * into person from public.voyager_profiles where id=p_user and registered_at is not null;
  if person.id is null then raise exception 'Complete your registration to report a scene.'; end if;
  if p_key is null or coalesce(length(trim(p_name)),0) not between 1 and 80
    or coalesce(length(trim(p_description)),0) not between 20 and 2000 then raise exception 'Invalid observation.'; end if;
  select * into room from public.dreamcatchers where slug='bay-area-01' and is_public and status<>'offline' for update;
  if room.id is null then raise exception 'This Parallax Array is unavailable.'; end if;

  if exists(select 1 from public.dreamcatcher_jobs where submitted_by=p_user
    and orchestration='dreamcatcher_rounds' and status not in ('completed','withdrawn'))
    or exists(select 1 from public.worlds w join public.explore_replay_queue q on q.world_id=w.id
      where w.submitted_by=p_user and q.admitted_at is null) then
    raise exception 'Finish your current observation before reporting another scene.';
  end if;

  wid:=public.create_observation_world(p_user,trim(p_name),trim(p_name),trim(p_description),
    coalesce(nullif(trim(person.display_name),''),'Unknown Operative'),'#1a1a2e','#16213e',null,room.id);
  insert into public.explore_replay_queue(world_id,submitted_at,staged_at,priority_report,queue_rank)
    select id,submitted_at,greatest(clock_timestamp(),submitted_at),true,public.explore_rank_for_new_report() from public.worlds where id=wid;
  insert into public.dreamcatcher_submissions(user_id,submission_key,world_id) values(p_user,p_key,wid);
  return wid;
end $$;

create or replace function public.advance_dreamcatcher_rounds() returns void
language plpgsql security invoker set search_path=public as $$
declare r public.dreamcatcher_rounds; req public.dreamcatcher_generation_requests; tid uuid; aid jsonb; publication_at timestamptz; staged public.explore_replay_queue; preferred_world text;
begin
  perform pg_advisory_xact_lock(770027);
  -- Cancellation covers graduation and stopped jobs, including late results.
  update public.dreamcatcher_rounds x set status='cancelled' from public.worlds w,public.dreamcatcher_jobs j
    where x.world_id=w.id and x.job_id=j.id and x.status not in ('settled','cancelled') and ((w.lifecycle_state<>'syncing' and not (x.round_number=1 and x.opened_at is null and w.lifecycle_state in ('proposed','picked'))) or j.status in ('withdrawn','completed'));
  update public.dreamcatcher_generation_requests q set status='cancelled'
    from public.dreamcatcher_rounds x where q.round_id=x.id and x.status='cancelled' and q.status<>'cancelled';
  update public.dreamcatcher_jobs j set status='completed',completed_at=now() from public.worlds w where j.world_id=w.id and j.orchestration='dreamcatcher_rounds' and w.lifecycle_state='stable' and j.status<>'completed';
  for r in select * from public.dreamcatcher_rounds where status='voting_open' and closes_at<=clock_timestamp()
    and (explore_rules=2 or not exists(select 1 from public.explore_replay_queue q where q.world_id=dreamcatcher_rounds.world_id)) loop
    perform public.settle_dreamcatcher_round(r.id);
  end loop;
  update public.dreamcatcher_rounds set status='awaiting_assets' where status='processing' and presentation_ready_at<=clock_timestamp();
  update public.dreamcatcher_jobs j set status='awaiting_dispatch' from public.dreamcatcher_rounds x where x.job_id=j.id and x.status='awaiting_assets' and j.status='processing';
  for r in select x.* from public.dreamcatcher_rounds x join public.dreamcatcher_generation_requests q on q.round_id=x.id
      where x.status='awaiting_assets' and q.status='ready'
      and (x.explore_rules=2 or not exists(select 1 from public.explore_replay_queue pending_replay where pending_replay.world_id=x.world_id)) loop
    select * into req from public.dreamcatcher_generation_requests where round_id=r.id;
    publication_at:=clock_timestamp();
    perform set_config('app.dreamcatcher_publish',r.id::text,true);
    insert into public.signal_tasks(thread_id,day_index,type,prompt,task_date,is_published,published_at,dreamcatcher_round_id,cosmo_session_id)
      select j.signal_thread_id,case when r.explore_rules=2 then
        coalesce((select max(t.day_index)+1 from public.signal_tasks t where t.thread_id=j.signal_thread_id),0) else r.round_number-1 end,'visual_match',coalesce(req.result->>'prompt','Which signal feels most true to this world?'),current_date,true,publication_at,r.id,req.result->>'sessionId'
      from public.dreamcatcher_jobs j where j.id=r.job_id returning id into tid;
    for aid in select value from jsonb_array_elements(req.result->'assets') loop
      insert into public.signal_task_assets(task_id,media,source_asset_id,source_url,processed_url,processed_path,display_url,asset_role,is_selected,display_order)
        values(tid,(aid->>'media')::public.signal_asset_media,aid->>'assetId',aid->>'url',coalesce(aid->>'processedUrl',aid->>'url'),aid->>'processedPath',aid->>'posterUrl','option',true,(aid->>'order')::integer);
    end loop;
    update public.dreamcatcher_rounds set status='voting_open',task_id=tid,opened_at=publication_at,closes_at=publication_at+case when r.explore_rules=2 then interval '24 hours' else interval '36 hours' end where id=r.id;
    update public.dreamcatcher_jobs set status='awaiting_vote',updated_at=now() where id=r.job_id;
    insert into public.dreamcatcher_notifications(round_id) values(r.id) on conflict do nothing;
  end loop;
  -- Bay Area keeps the shared search slot until the head's full candidate set publishes.
  update public.dreamcatchers set status='idle' where slug='bay-area-01' and status='processing'
    and not exists(select 1 from public.dreamcatcher_rounds active_round where active_round.explore_rules=2 and active_round.status in ('processing','awaiting_assets'));
  if not exists(select 1 from public.dreamcatcher_rounds active_round where active_round.explore_rules=2 and active_round.status in ('processing','awaiting_assets')) then
    if not exists(select 1 from public.dreamcatchers where slug='bay-area-01' and is_public and status not in ('paused','offline')) then return; end if;
    select * into staged from public.explore_replay_queue where admitted_at is null
      order by queue_rank nulls last,priority_report desc,submitted_at,world_id limit 1 for update;
    if found then
      if public.queue_explore_replay(staged.world_id,staged.staged_at) then
        update public.dreamcatcher_rounds set search_minutes=staged.search_minutes,requested_at=staged.submitted_at
          where world_id=staged.world_id and explore_rules=2 and round_number=1 and status='waiting_capacity';
        -- A ranked report starts as soon as it is admitted, so the curated order holds.
        if staged.priority_report or staged.queue_rank is not null then preferred_world:=staged.world_id; end if;
      end if;
      update public.explore_replay_queue set admitted_at=clock_timestamp() where world_id=staged.world_id;
    end if;
    select x.* into r from public.dreamcatcher_rounds x join public.dreamcatchers d on d.id=x.dreamcatcher_id
      where x.explore_rules=2 and x.status in ('waiting_capacity','queued') and d.slug='bay-area-01' and d.is_public and d.status not in ('offline','paused')
      order by (preferred_world is not null and x.world_id=preferred_world and x.round_number=1) desc,
        x.requested_at,x.id limit 1;
    if found then
      publication_at:=clock_timestamp();
      update public.dreamcatcher_rounds set status='processing',queued_at=publication_at,processing_started_at=publication_at,
        presentation_ready_at=publication_at+make_interval(mins=>r.search_minutes) where id=r.id;
      update public.dreamcatcher_jobs set status='processing',queued_at=publication_at,processing_started_at=publication_at,
        estimated_ready_at=publication_at+make_interval(mins=>r.search_minutes),updated_at=publication_at where id=r.job_id;
      update public.dreamcatchers set status='processing',updated_at=publication_at where id=r.dreamcatcher_id;
      if r.round_number=1 then
        update public.worlds set scan_until=publication_at+make_interval(mins=>r.search_minutes),scan_resolved_at=null where id=r.world_id;
      end if;
    end if;
  end if;
end $$;

notify pgrst, 'reload schema';
commit;
