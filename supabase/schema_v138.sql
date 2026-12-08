-- Explore runs keep their original report, historical rounds, and votes.
begin;
alter table public.dreamcatcher_rounds
  add column explore_cycle integer not null default 1,
  add column explore_rules integer not null default 1,
  add column search_minutes integer check (search_minutes between 10 and 30),
  drop constraint dreamcatcher_rounds_world_id_round_number_key,
  add unique(world_id,explore_cycle,round_number);
alter table public.dreamcatcher_rounds alter column explore_rules set default 2;
alter table public.dreamcatcher_rounds alter column search_minutes set default (10+floor(random()*21)::integer);

alter table public.dreamcatcher_notifications
  add column kind text not null default 'signals_ready' check (kind in ('signals_ready','owner_reminder')),
  drop constraint dreamcatcher_notifications_pkey,
  add primary key(round_id,kind);

create or replace function public.dreamcatcher_enqueue_generation(p_round uuid) returns void
language plpgsql security invoker set search_path=public as $$
declare r public.dreamcatcher_rounds; w public.worlds; prior jsonb;
begin
  select * into strict r from public.dreamcatcher_rounds where id=p_round;
  select * into strict w from public.worlds where id=r.world_id;
  select coalesce(jsonb_agg(jsonb_build_object('roundNumber',round_number,'feedback',feedback) order by round_number),'[]') into prior
    from public.dreamcatcher_rounds where world_id=r.world_id and explore_cycle=r.explore_cycle and status='settled';
  insert into public.dreamcatcher_generation_requests(round_id,input) values(r.id,jsonb_build_object(
    'roundId',r.id,'worldId',r.world_id,'roundNumber',r.round_number,'exploreRules',r.explore_rules,'exploreCycle',r.explore_cycle,
    'dream',jsonb_build_object('name',w.name,'description',w.description),'history',prior)) on conflict(round_id) do nothing;
end $$;

-- Restart one eligible original submission after WorldLab has passed live acceptance.
-- The explicit campaign cutoff prevents new Explore submissions joining the replay.
create function public.queue_explore_replay(p_world text,p_cutoff timestamptz) returns boolean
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
  select * into room from public.dreamcatchers where is_public and status not in ('offline','paused')
    order by (id=w.dreamcatcher_id) desc,slug limit 1;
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
revoke all on function public.queue_explore_replay(text,timestamptz) from public,anon,authenticated;
grant execute on function public.queue_explore_replay(text,timestamptz) to service_role;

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
  select * into room from public.dreamcatchers where slug=p_slug and is_public for update;
  if room.id is null or room.status='offline' then raise exception 'This Parallax Array is unavailable'; end if;
  -- The existing scheduler lock also serializes simultaneous submissions to different arrays.
  if exists(select 1 from public.dreamcatcher_jobs
    where submitted_by=p_user and orchestration='dreamcatcher_rounds' and status not in ('completed','withdrawn')) then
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

create or replace function public.settle_dreamcatcher_round(p_round uuid) returns boolean
language plpgsql security invoker set search_path = public as $$
declare r public.dreamcatcher_rounds; n integer; next_id uuid; result jsonb; winner public.signal_task_assets; survivors jsonb; eliminated text;
begin
  perform pg_advisory_xact_lock(770027);
  select * into r from public.dreamcatcher_rounds where id=p_round for update;
  if r.id is null or r.status not in ('voting_open','awaiting_initiator_feedback') or r.closes_at > clock_timestamp() then return false; end if;
  select count(*) into n from public.signal_responses where task_id=r.task_id;
  if n=0 then
    update public.dreamcatcher_rounds set status='awaiting_initiator_feedback' where id=r.id;
    if r.explore_rules=2 then
      insert into public.dreamcatcher_notifications(round_id,kind) values(r.id,'owner_reminder') on conflict do nothing;
    end if;
    return false;
  end if;
  select jsonb_build_object('puzzleType','visual_match','participants',n,'tiles',jsonb_agg(jsonb_build_object('assetId',a.source_asset_id,'votes',
    (select count(*) from public.signal_responses s where s.task_id=r.task_id and s.selected_asset_id=a.id)) order by a.display_order)) into result
    from public.signal_task_assets a where a.task_id=r.task_id and a.is_selected and a.asset_role='option';
  if r.explore_rules=2 and r.round_number<3 then
    with ranked as (
      select t.value->>'assetId' asset_id,row_number() over (order by (t.value->>'votes')::integer desc,t.ordinality) rank
      from jsonb_array_elements(result->'tiles') with ordinality as t(value,ordinality)
    ) select jsonb_agg(asset_id order by rank) filter(where rank<5-r.round_number),
      max(asset_id) filter(where rank=5-r.round_number) into survivors,eliminated from ranked;
    if eliminated is null or jsonb_array_length(survivors) is distinct from 4-r.round_number then
      raise exception 'Explore cannot settle with an incomplete candidate set';
    end if;
    result:=result||jsonb_build_object('survivingAssetIds',survivors,'eliminatedAssetId',eliminated);
  end if;
  update public.dreamcatcher_rounds set status='settled',settled_at=clock_timestamp(),feedback=result,
    settlement_reason=case when exists(select 1 from public.signal_responses where task_id=r.task_id and created_at>=r.closes_at) then 'initiator_fallback' else 'window_closed' end where id=r.id;
  -- Historical explorations already beyond Round 3 finish on their next valid settlement.
  if r.round_number >= 3 then
    select a.* into winner from public.signal_task_assets a
    where a.task_id=r.task_id and a.is_selected and a.asset_role='option'
      and a.media in ('image','video') and coalesce(nullif(a.processed_url,''),nullif(a.source_url,'')) is not null
    order by (select count(*) from public.signal_responses s where s.task_id=r.task_id and s.selected_asset_id=a.id) desc,
      a.display_order,a.id limit 1;
    if winner.id is null then raise exception 'No publishable observation result'; end if;

    insert into public.world_final_assets(world_id,media,url,poster_url,sort_order)
    values(r.world_id,winner.media::text,coalesce(nullif(winner.processed_url,''),winner.source_url),
      coalesce(nullif(winner.display_url,''),case when winner.media='image' then coalesce(nullif(winner.processed_url,''),winner.source_url) end),
      coalesce((select min(sort_order)-1 from public.world_final_assets where world_id=r.world_id),0));
    update public.worlds set lifecycle_state='stable',
      image_path=coalesce(nullif(winner.display_url,''),case when winner.media='image' then coalesce(nullif(winner.processed_url,''),winner.source_url) end,image_path)
      where id=r.world_id;
    update public.dreamcatcher_jobs set status='completed',completed_at=clock_timestamp(),updated_at=clock_timestamp()
      where id=r.job_id;
    return true;
  end if;
  update public.dreamcatcher_jobs set status='awaiting_dispatch',round_number=r.round_number+1,processing_started_at=null,estimated_ready_at=null,updated_at=now() where id=r.job_id;
  insert into public.dreamcatcher_rounds(job_id,world_id,dreamcatcher_id,initiator_id,round_number,explore_cycle,explore_rules)
    values(r.job_id,r.world_id,r.dreamcatcher_id,r.initiator_id,r.round_number+1,r.explore_cycle,r.explore_rules) returning id into next_id;
  perform public.dreamcatcher_enqueue_generation(next_id);
  return true;
end $$;

create or replace function public.advance_dreamcatcher_rounds() returns void
language plpgsql security invoker set search_path=public as $$
declare r public.dreamcatcher_rounds; room public.dreamcatchers; req public.dreamcatcher_generation_requests; tid uuid; aid jsonb; occupied integer; publication_at timestamptz;
begin
  perform pg_advisory_xact_lock(770027);
  -- Cancellation covers graduation and stopped jobs, including late results.
  update public.dreamcatcher_rounds x set status='cancelled' from public.worlds w,public.dreamcatcher_jobs j
    where x.world_id=w.id and x.job_id=j.id and x.status not in ('settled','cancelled') and ((w.lifecycle_state<>'syncing' and not (x.round_number=1 and x.opened_at is null and w.lifecycle_state in ('proposed','picked'))) or j.status in ('withdrawn','completed'));
  update public.dreamcatcher_generation_requests q set status='cancelled'
    from public.dreamcatcher_rounds x where q.round_id=x.id and x.status='cancelled' and q.status<>'cancelled';
  update public.dreamcatcher_jobs j set status='completed',completed_at=now() from public.worlds w where j.world_id=w.id and j.orchestration='dreamcatcher_rounds' and w.lifecycle_state='stable' and j.status<>'completed';
  for r in select * from public.dreamcatcher_rounds where status='voting_open' and closes_at<=clock_timestamp() loop
    perform public.settle_dreamcatcher_round(r.id);
  end loop;
  update public.dreamcatcher_rounds set status='awaiting_assets' where status='processing' and presentation_ready_at<=clock_timestamp();
  update public.dreamcatcher_jobs j set status='awaiting_dispatch' from public.dreamcatcher_rounds x where x.job_id=j.id and x.status='awaiting_assets' and j.status='processing';
  for r in select x.* from public.dreamcatcher_rounds x join public.dreamcatcher_generation_requests q on q.round_id=x.id
      where x.status='awaiting_assets' and q.status='ready' loop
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
  -- Shared capacity/working slot with any surviving legacy jobs.
  for room in select * from public.dreamcatchers where is_public and status not in ('offline','paused') for update loop
    select count(*) into occupied from public.dreamcatcher_jobs where dreamcatcher_id=room.id and status in ('queued','returning');
    for r in select * from public.dreamcatcher_rounds where dreamcatcher_id=room.id and status='waiting_capacity' and explore_rules=1 order by requested_at,id limit greatest(0,room.queue_capacity-occupied) loop
      update public.dreamcatcher_rounds set status='queued',queued_at=clock_timestamp() where id=r.id;
      update public.dreamcatcher_jobs set status='queued',queued_at=clock_timestamp(),updated_at=now() where id=r.job_id;
    end loop;
    if not exists(select 1 from public.dreamcatcher_jobs where dreamcatcher_id=room.id and status='processing')
      and not exists(select 1 from public.dreamcatcher_rounds where explore_rules=2 and status='processing') then
      select x.* into r from public.dreamcatcher_rounds x where x.dreamcatcher_id=room.id and x.status='queued' and x.explore_rules=1 order by x.queued_at,x.id limit 1;
      if found then
        update public.dreamcatcher_rounds set status='processing',processing_started_at=clock_timestamp(),presentation_ready_at=clock_timestamp()+make_interval(mins=>room.round_duration_minutes) where id=r.id;
        update public.dreamcatcher_jobs set status='processing',processing_started_at=clock_timestamp(),estimated_ready_at=clock_timestamp()+make_interval(mins=>room.round_duration_minutes),updated_at=now() where id=r.job_id;
        -- Restore the old device entry's first scanning window without using it to publish.
        if r.round_number=1 then
          update public.worlds set scan_until=(select presentation_ready_at from public.dreamcatcher_rounds where id=r.id),scan_resolved_at=null where id=r.world_id;
        end if;
        update public.dreamcatchers set status='processing',updated_at=now() where id=room.id;
      else
        update public.dreamcatchers set status='idle',updated_at=now() where id=room.id;
      end if;
    end if;
  end loop;
  -- One shared FIFO. Voting and waiting for assets do not hold the search slot.
  if not exists(select 1 from public.dreamcatcher_jobs where status='processing') then
    select x.* into r from public.dreamcatcher_rounds x join public.dreamcatchers d on d.id=x.dreamcatcher_id
      where x.explore_rules=2 and x.status in ('waiting_capacity','queued') and d.is_public and d.status not in ('offline','paused')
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

create or replace function public.claim_dreamcatcher_notification() returns jsonb
language plpgsql security invoker set search_path=public as $$
declare n public.dreamcatcher_notifications; r public.dreamcatcher_rounds; w public.worlds;
begin
  perform pg_advisory_xact_lock(770027);
  update public.dreamcatcher_notifications x set status='cancelled',lease_token=null from public.dreamcatcher_rounds y,public.worlds z
    where x.round_id=y.id and z.id=y.world_id and x.status in ('pending','sending')
    and (z.lifecycle_state<>'syncing'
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
    order by q.available_at,q.created_at,q.id
    limit greatest(1,least(p_limit,10)) for update of q skip locked
  )
  update public.dreamcatcher_generation_requests q
    set worldlab_lease=gen_random_uuid(),available_at=clock_timestamp()+interval '2 minutes',last_polled_at=clock_timestamp()
    from due where q.id=due.id returning q.id,q.input,q.worldlab_state,q.worldlab_lease;
$$;

create or replace function public.complete_dreamcatcher_worldlab(p_request uuid,p_lease uuid,p_state jsonb,p_result jsonb)
returns boolean language plpgsql security invoker set search_path=public as $$
declare q public.dreamcatcher_generation_requests; r public.dreamcatcher_rounds; a jsonb; n integer;
begin
  perform pg_advisory_xact_lock(770027);
  select * into q from public.dreamcatcher_generation_requests where id=p_request for update;
  select * into r from public.dreamcatcher_rounds where id=q.round_id;
  if q.id is null or q.worldlab_lease is distinct from p_lease or p_lease is null
    or q.status not in ('running','failed') or r.status in ('settled','cancelled')
    or not exists(select 1 from public.worlds where id=r.world_id and lifecycle_state='syncing') then return false; end if;
  if p_state->'payload' is distinct from q.worldlab_state->'payload'
    or p_state->>'batchId' is distinct from q.worldlab_state->>'batchId'
    or coalesce(p_state->>'batchId','') !~ '^bat_[0-9a-f]{12}$'
    or p_result->>'sessionId' is distinct from ('explore-r'||r.round_number||'-'||(p_state->'payload'->>'requestId'))
    or jsonb_typeof(p_result->'assets') is distinct from 'array' then raise exception 'Invalid WorldLab result'; end if;
  n:=jsonb_array_length(p_result->'assets');
  if (r.explore_rules=2 and n<>5-r.round_number) or n not between 2 and 4
    or (select count(distinct value->>'assetId') from jsonb_array_elements(p_result->'assets'))<>n
    or (select count(distinct value->>'candidateId') from jsonb_array_elements(p_result->'assets'))<>n
    or (select count(distinct value->>'order') from jsonb_array_elements(p_result->'assets'))<>n then
    raise exception 'Expected two to four distinct WorldLab candidates';
  end if;
  for a in select value from jsonb_array_elements(p_result->'assets') loop
    if coalesce(a->>'media','')<>'video' or coalesce(a->>'assetId','') !~ '^vid_[0-9a-f]{12}$'
      or coalesce(a->>'url','') !~ '^https://' or coalesce(a->>'processedUrl','') !~ '^https://'
      or coalesce(a->>'posterUrl','') !~ '^https://' or coalesce(a->>'order','') !~ '^[0-3]$'
      or not exists(select 1 from jsonb_array_elements(p_state->'payload'->'targets') t where t->>'candidateId'=a->>'candidateId') then
      raise exception 'Invalid WorldLab candidate asset';
    end if;
  end loop;
  update public.dreamcatcher_generation_requests set status='ready',result=p_result,worldlab_state=p_state,
    worldlab_lease=null,ready_at=clock_timestamp(),last_error=null where id=q.id;
  return true;
end $$;

create or replace function public.dispatch_dreamcatcher_generation(p_request uuid,p_sessions jsonb) returns bigint
language plpgsql security invoker set search_path=public as $$
declare q public.dreamcatcher_generation_requests; r public.dreamcatcher_rounds; payload jsonb; cid bigint;
begin
  perform pg_advisory_xact_lock(770027);
  select * into q from public.dreamcatcher_generation_requests where id=p_request for update;
  select * into r from public.dreamcatcher_rounds where id=q.round_id;
  if q.id is null or q.status='cancelled' or r.status in ('settled','cancelled') or not exists(select 1 from public.worlds where id=r.world_id and (lifecycle_state='syncing' or (r.round_number=1 and lifecycle_state in ('proposed','picked')))) then return null; end if;
  if r.explore_rules=2 or q.worldlab_lease is not null or q.worldlab_state ? 'payload' or q.worldlab_recovered_at is not null then return null; end if;
  if q.cosmo_request_id is not null then return q.cosmo_request_id; end if;
  if jsonb_typeof(p_sessions) is distinct from 'array' then raise exception 'Invalid session baseline'; end if;
  payload:='{}'::jsonb;
  if r.round_number>1 then
    select jsonb_build_object('puzzleType',feedback->>'puzzleType','tiles',feedback->'tiles') into payload
      from public.dreamcatcher_rounds where world_id=r.world_id and round_number=r.round_number-1 and status='settled';
    if payload is null then raise exception 'Previous round is not settled'; end if;
  end if;
  -- Promote only here, never as a side effect of submitting or entering the device queue.
  update public.worlds set lifecycle_state='syncing' where id=r.world_id and lifecycle_state in ('proposed','picked');
  perform set_config('app.dreamcatcher_request','round',true);
  insert into public.cosmo_requests(world_id,type,payload) values(r.world_id,'expansion',payload) returning id into cid;
  update public.dreamcatcher_generation_requests set cosmo_request_id=cid,baseline_sessions=p_sessions,status='running',attempt=1,last_error=null where id=q.id;
  return cid;
end $$;
-- Onboarding can still be saved without sharing when this account already has an Explore proposal.
do $$
declare definition text; marker text := '  if (p_answers->>''shareObservation'')::boolean then';
begin
  if to_regprocedure('public.save_voyager_intake(uuid,jsonb)') is not null then
    definition:=pg_get_functiondef('public.save_voyager_intake(uuid,jsonb)'::regprocedure);
    if position(marker in definition)=0 then raise exception 'Review Explore admission in Voyager profile intake'; end if;
    execute replace(definition, marker, marker || chr(10) || $guard$    if exists(select 1 from public.dreamcatcher_jobs j where j.submitted_by=p_user
      and j.orchestration='dreamcatcher_rounds' and j.status not in ('completed','withdrawn')) then
      raise exception 'Finish your current exploration before sharing another report. You can save your profile without sharing.';
    end if;$guard$);
  end if;
end $$;
commit;
