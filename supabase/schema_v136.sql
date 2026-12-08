-- Admission, voting and atomic publication for registered Parallax Array users.
begin;

create index if not exists dreamcatcher_jobs_active_member_idx
  on public.dreamcatcher_jobs(submitted_by)
  where orchestration='dreamcatcher_rounds' and status not in ('completed','withdrawn');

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
  if (select count(*) from public.dreamcatcher_jobs where dreamcatcher_id=room.id and status in ('queued','returning')) + (select count(*) from public.dreamcatcher_rounds where dreamcatcher_id=room.id and status='waiting_capacity') >= room.queue_capacity then raise exception 'Parallax Array queue is full'; end if;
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
declare r public.dreamcatcher_rounds; n integer; next_id uuid; result jsonb; winner public.signal_task_assets;
begin
  perform pg_advisory_xact_lock(770027);
  select * into r from public.dreamcatcher_rounds where id=p_round for update;
  if r.id is null or r.status not in ('voting_open','awaiting_initiator_feedback') or r.closes_at > clock_timestamp() then return false; end if;
  select count(*) into n from public.signal_responses where task_id=r.task_id;
  if n=0 then
    update public.dreamcatcher_rounds set status='awaiting_initiator_feedback' where id=r.id;
    return false;
  end if;
  select jsonb_build_object('puzzleType','visual_match','participants',n,'tiles',jsonb_agg(jsonb_build_object('assetId',a.source_asset_id,'votes',
    (select count(*) from public.signal_responses s where s.task_id=r.task_id and s.selected_asset_id=a.id)) order by a.display_order)) into result
    from public.signal_task_assets a where a.task_id=r.task_id and a.is_selected and a.asset_role='option';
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
  insert into public.dreamcatcher_rounds(job_id,world_id,dreamcatcher_id,initiator_id,round_number)
    values(r.job_id,r.world_id,r.dreamcatcher_id,r.initiator_id,r.round_number+1) returning id into next_id;
  perform public.dreamcatcher_enqueue_generation(next_id);
  return true;
end $$;

create or replace function public.respond_dreamcatcher_round(p_task uuid,p_asset uuid,p_user uuid) returns jsonb
language plpgsql security invoker set search_path = public as $$
declare r public.dreamcatcher_rounds; w public.worlds; role_name text; prior uuid; n integer; advanced boolean:=false; decision_at timestamptz;
begin
  perform pg_advisory_xact_lock(770027);
  decision_at:=clock_timestamp();
  select * into r from public.dreamcatcher_rounds where task_id=p_task for update;
  if r.id is null then raise exception 'Round not found'; end if;
  select selected_asset_id into prior from public.signal_responses where task_id=p_task and user_id=p_user;
  if prior is not null then
    if prior<>p_asset then raise exception 'Your response is already recorded'; end if;
    return jsonb_build_object('advanced',r.status='settled');
  end if;
  if r.status not in ('voting_open','awaiting_initiator_feedback') or r.opened_at is null then raise exception 'This round is not accepting responses'; end if;
  select * into w from public.worlds where id=r.world_id;
  if w.lifecycle_state<>'syncing' then raise exception 'This exploration has ended'; end if;
  select role::text into role_name from public.voyager_profiles where id=p_user and registered_at is not null;
  if role_name is null then raise exception 'Complete your registration to vote'; end if;
  if decision_at>=r.closes_at then
    select count(*) into n from public.signal_responses where task_id=p_task;
    if n<>0 or p_user<>r.initiator_id then raise exception 'Voting closed. Only the original submitter can continue an unanswered round'; end if;
  elsif not (role_name='architect' or w.vote_scope='all' or (w.vote_scope='self' and p_user=w.discoverer_id) or (w.vote_scope='voters' and role_name='voyager')) then
    raise exception 'You are not eligible to vote on this world';
  end if;
  if not exists(select 1 from public.signal_task_assets where id=p_asset and task_id=p_task and is_selected and asset_role='option') then raise exception 'Invalid signal'; end if;
  perform set_config('app.dreamcatcher_response',r.id::text,true);
  insert into public.signal_responses(task_id,user_id,selected_asset_id,created_at) values(p_task,p_user,p_asset,decision_at);
  if decision_at>=r.closes_at then advanced:=public.settle_dreamcatcher_round(r.id); end if;
  return jsonb_build_object('advanced',advanced);
end $$;

-- An unfinished exploration cannot be withdrawn to claim another submission.
create or replace function public.stop_dreamcatcher_world(p_world text,p_user uuid)
returns void language plpgsql security invoker set search_path=public as $$
begin
  raise exception 'Observations finish after their final result is published.';
end $$;

-- The existing administrative completion flow must not skip community settlement.
create function public.guard_active_parallax_graduation()
returns trigger language plpgsql security invoker set search_path=public as $$
begin
  if new.lifecycle_state='stable' and old.lifecycle_state is distinct from new.lifecycle_state
     and exists(select 1 from public.dreamcatcher_jobs j
       join public.dreamcatcher_rounds r on r.job_id=j.id
       where j.world_id=new.id and j.orchestration='dreamcatcher_rounds'
         and j.status not in ('completed','withdrawn')
         and not exists(select 1 from public.dreamcatcher_rounds done
           where done.job_id=j.id and done.round_number>=3 and done.status='settled')) then
    raise exception 'This observation must finish its voting rounds before it can be published.';
  end if;
  return new;
end $$;
create trigger guard_active_parallax_graduation before update of lifecycle_state on public.worlds
  for each row execute function public.guard_active_parallax_graduation();

-- The new web flow must fail closed if it is deployed before this migration.
-- Older app and cron versions still call the hardened functions above.
create function public.submit_registered_parallax_observation(p_user uuid,p_slug text,p_name text,p_description text,p_key uuid)
returns text language sql security invoker set search_path=public as $$
  select public.submit_dreamcatcher_round_world(p_user,p_slug,p_name,p_description,p_key);
$$;

create function public.respond_registered_parallax_round(p_task uuid,p_asset uuid,p_user uuid)
returns jsonb language sql security invoker set search_path=public as $$
  select public.respond_dreamcatcher_round(p_task,p_asset,p_user);
$$;

revoke all on function public.submit_dreamcatcher_round_world(uuid,text,text,text,uuid),
  public.settle_dreamcatcher_round(uuid), public.respond_dreamcatcher_round(uuid,uuid,uuid),
  public.stop_dreamcatcher_world(text,uuid), public.guard_active_parallax_graduation(),
  public.submit_registered_parallax_observation(uuid,text,text,text,uuid),
  public.respond_registered_parallax_round(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.submit_dreamcatcher_round_world(uuid,text,text,text,uuid),
  public.settle_dreamcatcher_round(uuid), public.respond_dreamcatcher_round(uuid,uuid,uuid),
  public.stop_dreamcatcher_world(text,uuid), public.guard_active_parallax_graduation(),
  public.submit_registered_parallax_observation(uuid,text,text,text,uuid),
  public.respond_registered_parallax_round(uuid,uuid,uuid) to service_role;

commit;
