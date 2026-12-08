-- Activate one Bay Area search lane once the pre-staged campaign and app are ready.
begin;
update public.dreamcatchers set is_public=false where slug='london-01';
create or replace function public.queue_explore_replay(p_world text,p_cutoff timestamptz) returns boolean
language plpgsql security invoker set search_path=public as $$
declare w public.worlds; j public.dreamcatcher_jobs; room public.dreamcatchers; tid uuid; rid uuid; cycle integer;
begin
  perform pg_advisory_xact_lock(770027);
  select * into w from public.worlds where id=p_world for update;
  if w.id is null or w.is_test is true or w.submitted_at is null or p_cutoff is null or w.submitted_at>p_cutoff
    or not exists(select 1 from public.voyager_profiles where id=w.submitted_by and registered_at is not null)
    or exists(select 1 from public.world_final_assets where world_id=w.id and nullif(url,'') is not null) then return false; end if;
  if exists(select 1 from public.dreamcatcher_rounds where world_id=w.id and explore_rules=2) then
    return exists(select 1 from public.dreamcatcher_rounds where world_id=w.id and explore_cycle>1 and explore_rules=2);
  end if;
  select * into room from public.dreamcatchers where slug='bay-area-01' and is_public and status not in ('offline','paused');
  if room.id is null then return false; end if;
  select * into j from public.dreamcatcher_jobs where world_id=w.id order by (orchestration='dreamcatcher_rounds') desc,queued_at,id limit 1 for update;
  select greatest(coalesce(max(explore_cycle),1),1)+1 into cycle from public.dreamcatcher_rounds where world_id=w.id;
  update public.dreamcatcher_rounds set status='cancelled' where world_id=w.id and status not in ('cancelled','settled');
  update public.dreamcatcher_generation_requests q set status='cancelled',worldlab_lease=null
    from public.dreamcatcher_rounds r where q.round_id=r.id and r.world_id=w.id and r.status='cancelled'
      and q.status not in ('ready','cancelled');
  update public.dreamcatcher_notifications n set status='cancelled',lease_token=null
    from public.dreamcatcher_rounds r where n.round_id=r.id and r.world_id=w.id and n.status in ('pending','sending');
  if j.id is null then
    select id into tid from public.signal_threads where world_id=w.id order by id limit 1;
    if tid is null then
      insert into public.signal_threads(world_id,type,created_by,orchestration) values(w.id,'visual_match',w.submitted_by,'dreamcatcher_rounds') returning id into tid;
    else
      update public.signal_threads set orchestration='dreamcatcher_rounds' where id=tid;
    end if;
    insert into public.dreamcatcher_jobs(dreamcatcher_id,world_id,submitted_by,status,round_number,round_duration_minutes,signal_thread_id,orchestration)
      values(room.id,w.id,w.submitted_by,'awaiting_dispatch',1,room.round_duration_minutes,tid,'dreamcatcher_rounds') returning * into j;
  else
    tid:=j.signal_thread_id;
    if tid is null then
      select id into tid from public.signal_threads where world_id=w.id order by id limit 1;
      if tid is null then insert into public.signal_threads(world_id,type,created_by,orchestration)
        values(w.id,'visual_match',w.submitted_by,'dreamcatcher_rounds') returning id into tid; end if;
    end if;
    update public.signal_threads set orchestration='dreamcatcher_rounds' where id=tid;
    update public.dreamcatcher_jobs set dreamcatcher_id=room.id,signal_thread_id=tid,orchestration='dreamcatcher_rounds',status='awaiting_dispatch',
      round_number=1,queued_at=clock_timestamp(),processing_started_at=null,estimated_ready_at=null,completed_at=null,updated_at=clock_timestamp() where id=j.id;
  end if;
  update public.worlds set lifecycle_state='syncing',dreamcatcher_id=room.id,scan_until=null,scan_resolved_at=null where id=w.id;
  insert into public.dreamcatcher_rounds(job_id,world_id,dreamcatcher_id,initiator_id,round_number,explore_cycle)
    values(j.id,w.id,room.id,w.submitted_by,1,cycle) returning id into rid;
  perform public.dreamcatcher_enqueue_generation(rid);
  return true;
end $$;

create or replace function public.submit_dreamcatcher_round_world(p_user uuid,p_slug text,p_name text,p_description text,p_key uuid)
returns text language plpgsql security invoker set search_path = public as $$
declare room public.dreamcatchers; person public.voyager_profiles; wid text; tid uuid; jid uuid; rid uuid;
begin
  perform pg_advisory_xact_lock(770027);
  select world_id into wid from public.dreamcatcher_submissions where user_id=p_user and submission_key=p_key;
  if wid is not null then return wid; end if;
  select * into person from public.voyager_profiles where id=p_user;
  if person.id is null or person.registered_at is null then raise exception 'Complete your registration to report a scene'; end if;
  if length(trim(p_name)) not between 1 and 80 or length(trim(p_description)) not between 20 and 2000 then raise exception 'Invalid observation'; end if;
  select * into room from public.dreamcatchers where slug='bay-area-01' and is_public for update;
  if room.id is null or room.status='offline' then raise exception 'This Parallax Array is unavailable'; end if;
  -- The existing scheduler lock also serializes simultaneous submissions to different arrays.
  if exists(select 1 from public.dreamcatcher_jobs
    where submitted_by=p_user and orchestration='dreamcatcher_rounds' and status not in ('completed','withdrawn'))
    or exists(select 1 from public.explore_replay_queue staged join public.worlds w on w.id=staged.world_id
      where staged.admitted_at is null and w.submitted_by=p_user) then
    raise exception 'Finish your current observation before reporting another scene.';
  end if;
  wid := public.create_observation_world(p_user,trim(p_name),trim(p_name),trim(p_description),
    coalesce(nullif(trim(person.display_name),''),'Unknown Operative'),'#1a1a2e','#16213e',null,room.id);
  insert into public.signal_threads(world_id,type,created_by,orchestration) values(wid,'visual_match',p_user,'dreamcatcher_rounds') returning id into tid;
  insert into public.dreamcatcher_jobs(dreamcatcher_id,world_id,submitted_by,status,round_number,round_duration_minutes,signal_thread_id,orchestration)
    values(room.id,wid,p_user,'awaiting_dispatch',1,room.round_duration_minutes,tid,'dreamcatcher_rounds') returning id into jid;
  insert into public.dreamcatcher_rounds(job_id,world_id,dreamcatcher_id,initiator_id,round_number)
    values(jid,wid,room.id,p_user,1) returning id into rid;
  insert into public.dreamcatcher_submissions values(p_user,p_key,wid);
  perform public.dreamcatcher_enqueue_generation(rid);
  return wid;
end $$;

create or replace function public.advance_dreamcatcher_rounds() returns void
language plpgsql security invoker set search_path=public as $$
declare r public.dreamcatcher_rounds; room public.dreamcatchers; req public.dreamcatcher_generation_requests; tid uuid; aid jsonb; occupied integer; publication_at timestamptz; staged public.explore_replay_queue;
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
    select * into staged from public.explore_replay_queue where admitted_at is null order by submitted_at,world_id limit 1 for update;
    if found then
      if public.queue_explore_replay(staged.world_id,staged.staged_at) then
        update public.dreamcatcher_rounds set search_minutes=staged.search_minutes,requested_at=staged.submitted_at
          where world_id=staged.world_id and explore_rules=2 and round_number=1 and status='waiting_capacity';
      end if;
      update public.explore_replay_queue set admitted_at=clock_timestamp() where world_id=staged.world_id;
    end if;
    select x.* into r from public.dreamcatcher_rounds x join public.dreamcatchers d on d.id=x.dreamcatcher_id
      where x.explore_rules=2 and x.status in ('waiting_capacity','queued') and d.slug='bay-area-01' and d.is_public and d.status not in ('offline','paused')
      order by x.requested_at,x.id limit 1;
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

create or replace function public.claim_dreamcatcher_worldlab(p_limit integer)
returns table(id uuid,input jsonb,state jsonb,lease uuid)
language sql security invoker set search_path=public as $$
  with due as (
    select q.id from public.dreamcatcher_generation_requests q
    join public.dreamcatcher_rounds r on r.id=q.round_id
    where q.status in ('pending','running','failed') and q.available_at<=clock_timestamp()
      and (q.cosmo_request_id is null or q.worldlab_recovered_at is not null)
      and r.status not in ('settled','cancelled')
      and (r.explore_rules=1 or r.processing_started_at is not null)
      and (r.explore_rules=2 or not exists(select 1 from public.explore_replay_queue staged where staged.world_id=r.world_id))
    order by q.available_at,q.created_at,q.id
    limit greatest(1,least(p_limit,10)) for update of q skip locked
  )
  update public.dreamcatcher_generation_requests q
    set worldlab_lease=gen_random_uuid(),available_at=clock_timestamp()+interval '2 minutes',last_polled_at=clock_timestamp()
    from due where q.id=due.id returning q.id,q.input,q.worldlab_state,q.worldlab_lease;
$$;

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
      or (x.kind='owner_reminder' and y.status<>'awaiting_initiator_feedback'));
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

do $$
declare definition text;
begin
  if to_regprocedure('public.save_voyager_intake(uuid,jsonb)') is not null then
    definition:=pg_get_functiondef('public.save_voyager_intake(uuid,jsonb)'::regprocedure);
    if position('london-01' in definition)>0 then execute replace(definition,'london-01','bay-area-01'); end if;
  end if;
end $$;
commit;
