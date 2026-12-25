-- Preserve v149 scheduling and settlement. Release failed searches under the same lock.
begin;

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
  -- Keep the receipt and the original request for an off-device recheck.
  -- Lock the request against concurrent claims. Allow a live two-minute lease
  -- to finish, but fence even a repeatedly renewed lease after five more minutes.
  for req in
    select q.* from public.dreamcatcher_rounds x
    join public.dreamcatcher_generation_requests q on q.round_id=x.id
    where x.explore_rules=2 and x.status in ('processing','awaiting_assets')
      and x.task_id is null and x.opened_at is null
      and q.status in ('pending','running','failed') and q.result is null
      and (q.cosmo_request_id is null or q.worldlab_recovered_at is not null)
      and (
        (q.status='failed' and q.available_at='infinity' and q.worldlab_lease is null)
        or (x.presentation_ready_at <= now()-interval '30 minutes'
          and (q.worldlab_lease is null or q.available_at<=now()
            or x.presentation_ready_at <= now()-interval '35 minutes'))
      )
    for update of q
  loop
    update public.dreamcatcher_rounds set status='provider_review'
      where id=req.round_id returning * into strict r;
    update public.dreamcatcher_generation_requests set
      status='failed',available_at='infinity',worldlab_lease=null,
      worldlab_state=worldlab_state||jsonb_build_object('reviewPaused',true,
        'reviewReason',case when req.available_at='infinity' and req.status='failed'
          then 'terminal_failure' else 'search_timeout' end,'reviewPausedAt',now()),
      last_error=coalesce(last_error,'WorldLab search deadline exceeded')
      where id=req.id;
    update public.dreamcatcher_jobs set status='awaiting_dispatch',estimated_ready_at=null,updated_at=now()
      where id=r.job_id;
    update public.worlds set scan_until=null where id=r.world_id;
    raise warning 'Explore search paused for review: round=% request=% reason=%',r.id,req.id,
      case when req.available_at='infinity' and req.status='failed' then 'terminal_failure' else 'search_timeout' end;
  end loop;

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

-- Keep the review marker when manually retrying a timeout before first submission.
create or replace function public.prepare_dreamcatcher_worldlab(p_request uuid,p_lease uuid,p_payload jsonb)
returns boolean language plpgsql security invoker set search_path=public as $$
declare q public.dreamcatcher_generation_requests; r public.dreamcatcher_rounds;
begin
  perform pg_advisory_xact_lock(770027);
  select * into q from public.dreamcatcher_generation_requests where id=p_request for update;
  select * into r from public.dreamcatcher_rounds where id=q.round_id;
  if q.id is null or q.worldlab_lease is distinct from p_lease or p_lease is null
    or q.status not in ('pending','running','failed') or r.status in ('settled','cancelled') then return false; end if;
  if q.worldlab_state ? 'payload' then return q.worldlab_state->'payload'=p_payload; end if;
  if p_payload->>'requestId' is distinct from ('putopia-dreamcatcher-'||p_request::text)
    or p_payload->>'worldId' is distinct from r.world_id
    or p_payload->>'roundNumber' is distinct from r.round_number::text then raise exception 'Invalid WorldLab request'; end if;
  update public.worlds set lifecycle_state='syncing' where id=r.world_id
    and (lifecycle_state='syncing' or (r.round_number=1 and lifecycle_state in ('proposed','picked')));
  if not found then return false; end if;
  update public.dreamcatcher_generation_requests set status='running',attempt=1,
    worldlab_state=worldlab_state||jsonb_build_object('payload',p_payload),last_error=null where id=q.id;
  return true;
end $$;

-- Merge checkpoints without replacing a payload committed before a lost RPC response.
notify pgrst, 'reload schema';
commit;
