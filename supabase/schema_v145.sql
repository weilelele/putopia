-- Explore accepts two to four opening candidates and eliminates one at each vote.
begin;

create or replace function public.settle_dreamcatcher_round(p_round uuid) returns boolean
language plpgsql security invoker set search_path = public as $$
declare r public.dreamcatcher_rounds; n integer; option_count integer; next_id uuid; result jsonb; winner public.signal_task_assets; survivors jsonb; eliminated text;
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
    (select count(*) from public.signal_responses s where s.task_id=r.task_id and s.selected_asset_id=a.id)) order by a.display_order,a.id)),count(*) into result,option_count
    from public.signal_task_assets a where a.task_id=r.task_id and a.is_selected and a.asset_role='option';
  if r.explore_rules=2 then
    if option_count not between 2 and 5-r.round_number then
      raise exception 'Explore cannot settle with an invalid candidate count';
    end if;
    with ranked as (
      select t.value->>'assetId' asset_id,row_number() over (order by (t.value->>'votes')::integer desc,t.ordinality) rank
      from jsonb_array_elements(result->'tiles') with ordinality as t(value,ordinality)
    ) select jsonb_agg(asset_id order by rank) filter(where rank<option_count),
      max(asset_id) filter(where rank=option_count) into survivors,eliminated from ranked;
    if eliminated is null or jsonb_array_length(survivors) is distinct from option_count-1 then
      raise exception 'Explore cannot settle with an incomplete candidate set';
    end if;
    result:=result||jsonb_build_object('survivingAssetIds',survivors,'eliminatedAssetId',eliminated);
  end if;
  update public.dreamcatcher_rounds set status='settled',settled_at=clock_timestamp(),feedback=result,
    settlement_reason=case when exists(select 1 from public.signal_responses where task_id=r.task_id and created_at>=r.closes_at) then 'initiator_fallback' else 'window_closed' end where id=r.id;
  -- Explore ends with a two-option ballot. Historical rounds use their original schedule.
  if (r.explore_rules=2 and option_count=2) or (r.explore_rules<>2 and r.round_number>=3) then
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

create or replace function public.complete_dreamcatcher_worldlab(p_request uuid,p_lease uuid,p_state jsonb,p_result jsonb)
returns boolean language plpgsql security invoker set search_path=public as $$
declare q public.dreamcatcher_generation_requests; r public.dreamcatcher_rounds; a jsonb; n integer; expected integer;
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
  if r.explore_rules=2 and r.round_number>1 then
    select jsonb_array_length(prior.feedback->'survivingAssetIds') into expected
      from public.dreamcatcher_rounds prior
      where prior.world_id=r.world_id and prior.explore_cycle=r.explore_cycle
        and prior.round_number=r.round_number-1 and prior.status='settled';
  end if;
  if n not between 2 and 4
    or (r.explore_rules=2 and r.round_number>1 and (n is distinct from expected or n>5-r.round_number))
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

-- Checkpoint one fresh opening batch before the worker crosses the network.
create function public.regenerate_dreamcatcher_worldlab(p_request uuid,p_lease uuid,p_batch text)
returns boolean language plpgsql security invoker set search_path=public as $$
begin
  perform pg_advisory_xact_lock(770027);
  update public.dreamcatcher_generation_requests q set
    worldlab_state=jsonb_build_object(
      'payload',jsonb_set(q.worldlab_state->'payload','{requestId}',to_jsonb('putopia-dreamcatcher-'||q.id::text||'-regenerate-1')),
      'regeneratedFrom',p_batch
    ),status='running',available_at=clock_timestamp(),worldlab_lease=null,last_error=null
  from public.dreamcatcher_rounds r
  where q.id=p_request and q.round_id=r.id and q.worldlab_lease=p_lease
    and q.status in ('running','failed') and q.result is null
    and q.worldlab_state->>'batchId'=p_batch and q.worldlab_state ? 'payload'
    and not (q.worldlab_state ? 'regeneratedFrom')
    and r.explore_rules=2 and r.round_number=1 and r.opened_at is null
    and r.status in ('processing','awaiting_assets')
    and exists(select 1 from public.worlds where id=r.world_id and lifecycle_state='syncing');
  return found;
end $$;

revoke all on function public.regenerate_dreamcatcher_worldlab(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.regenerate_dreamcatcher_worldlab(uuid,uuid,text) to service_role;

commit;
