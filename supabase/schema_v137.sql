-- Durable WorldLab requests. Existing Cosmo inbox IDs and published rounds stay intact.
begin;
alter table public.dreamcatcher_generation_requests
  add column worldlab_state jsonb not null default '{}',
  add column worldlab_lease uuid,
  add column worldlab_recovered_at timestamptz;

create function public.claim_dreamcatcher_worldlab(p_limit integer)
returns table(id uuid,input jsonb,state jsonb,lease uuid)
language sql security invoker set search_path=public as $$
  with due as (
    select q.id from public.dreamcatcher_generation_requests q
    join public.dreamcatcher_rounds r on r.id=q.round_id
    where q.status in ('pending','running','failed') and q.available_at<=clock_timestamp()
      and (q.cosmo_request_id is null or q.worldlab_recovered_at is not null)
      and r.status not in ('settled','cancelled')
    order by q.available_at,q.created_at,q.id
    limit greatest(1,least(p_limit,10)) for update of q skip locked
  )
  update public.dreamcatcher_generation_requests q
    set worldlab_lease=gen_random_uuid(),available_at=clock_timestamp()+interval '2 minutes',last_polled_at=clock_timestamp()
    from due where q.id=due.id returning q.id,q.input,q.worldlab_state,q.worldlab_lease;
$$;

-- Persist the exact request before crossing the network. Never rebuild it after an uncertain submit.
create function public.prepare_dreamcatcher_worldlab(p_request uuid,p_lease uuid,p_payload jsonb)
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
    worldlab_state=jsonb_build_object('payload',p_payload),last_error=null where id=q.id;
  return true;
end $$;

-- Merge checkpoints without replacing a payload committed before a lost RPC response.
create function public.save_dreamcatcher_worldlab(p_request uuid,p_lease uuid,p_state jsonb,
  p_status text,p_error text,p_available timestamptz)
returns boolean language plpgsql security invoker set search_path=public as $$
begin
  if p_status is not null and (p_status not in ('running','failed') or p_available is null) then
    raise exception 'Invalid WorldLab checkpoint';
  end if;
  update public.dreamcatcher_generation_requests set
    worldlab_state=worldlab_state||(p_state-'payload'),
    status=coalesce(p_status,status),
    last_error=case when p_status is null then last_error else p_error end,
    available_at=coalesce(p_available,available_at),
    worldlab_lease=case when p_status is null then worldlab_lease else null end
  where id=p_request and worldlab_lease=p_lease and status in ('pending','running','failed');
  return found;
end $$;

create function public.complete_dreamcatcher_worldlab(p_request uuid,p_lease uuid,p_state jsonb,p_result jsonb)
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
  if n not between 2 and 4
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

-- An operator authorizes recovery for one failed legacy request after inspecting the old provider.
create function public.recover_dreamcatcher_with_worldlab(p_request uuid)
returns boolean language plpgsql security invoker set search_path=public as $$
begin
  perform pg_advisory_xact_lock(770027);
  update public.dreamcatcher_generation_requests q set status='pending',available_at=clock_timestamp(),
    worldlab_recovered_at=clock_timestamp(),last_error=null
  from public.dreamcatcher_rounds r
  where q.id=p_request and r.id=q.round_id and q.cosmo_request_id is not null and q.status='failed'
    and r.status='awaiting_assets' and q.result is null and q.worldlab_recovered_at is null;
  if found then return true; end if;
  return exists(select 1 from public.dreamcatcher_generation_requests where id=p_request and worldlab_recovered_at is not null);
end $$;

-- Fence old workers that began just before the cutover.
create or replace function public.dispatch_dreamcatcher_generation(p_request uuid,p_sessions jsonb) returns bigint
language plpgsql security invoker set search_path=public as $$
declare q public.dreamcatcher_generation_requests; r public.dreamcatcher_rounds; payload jsonb; cid bigint;
begin
  perform pg_advisory_xact_lock(770027);
  select * into q from public.dreamcatcher_generation_requests where id=p_request for update;
  select * into r from public.dreamcatcher_rounds where id=q.round_id;
  if q.id is null or q.status='cancelled' or r.status in ('settled','cancelled') or not exists(select 1 from public.worlds where id=r.world_id and (lifecycle_state='syncing' or (r.round_number=1 and lifecycle_state in ('proposed','picked')))) then return null; end if;
  if q.worldlab_lease is not null or q.worldlab_state ? 'payload' or q.worldlab_recovered_at is not null then return null; end if;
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

create or replace function public.complete_dreamcatcher_generation(p_request uuid,p_result jsonb) returns boolean
language plpgsql security invoker set search_path=public as $$
declare q public.dreamcatcher_generation_requests; r public.dreamcatcher_rounds; a jsonb;
begin
  perform pg_advisory_xact_lock(770027);
  select * into q from public.dreamcatcher_generation_requests where id=p_request for update;
  select * into r from public.dreamcatcher_rounds where id=q.round_id;
  if q.id is null or q.cosmo_request_id is null or q.worldlab_recovered_at is not null or q.status not in ('running','failed','ready') then return false; end if;
  if r.status='cancelled' or not exists(select 1 from public.worlds where id=r.world_id and lifecycle_state='syncing') then return false; end if;
  if q.status='ready' then return q.result->>'sessionId'=p_result->>'sessionId'; end if;
  if coalesce(p_result->>'sessionId','')='' or q.baseline_sessions ? (p_result->>'sessionId') then return false; end if;
  if exists(select 1 from public.dreamcatcher_generation_requests other join public.dreamcatcher_rounds prior on prior.id=other.round_id
    where prior.world_id=r.world_id and other.id<>q.id and other.result->>'sessionId'=p_result->>'sessionId') then return false; end if;
  if jsonb_typeof(p_result->'assets') is distinct from 'array' then raise exception 'Invalid assets'; end if;
  if jsonb_array_length(p_result->'assets') not between 2 and 8 then raise exception 'Expected 2 to 8 signals'; end if;
  if (select count(distinct value->>'assetId') from jsonb_array_elements(p_result->'assets')) <> jsonb_array_length(p_result->'assets') then raise exception 'Duplicate assets'; end if;
  for a in select value from jsonb_array_elements(p_result->'assets') loop
    if coalesce(a->>'media','') not in ('image','video') or coalesce(a->>'url','') !~ '^https://' or coalesce(a->>'assetId','')='' then raise exception 'Invalid signal asset'; end if;
  end loop;
  update public.dreamcatcher_generation_requests set status='ready',result=p_result,ready_at=clock_timestamp(),last_error=null where id=q.id;
  return true;
end $$;

create or replace function public.retry_dreamcatcher_generation(p_request uuid) returns boolean
language plpgsql security invoker set search_path=public as $$
begin
  perform pg_advisory_xact_lock(770027);
  update public.dreamcatcher_generation_requests q set status=case when cosmo_request_id is null then 'pending' else 'running' end,
    last_error=null,available_at=clock_timestamp(),worldlab_lease=null
    from public.dreamcatcher_rounds r, public.worlds w
    where q.id=p_request and q.round_id=r.id and r.world_id=w.id
      and (w.lifecycle_state='syncing' or (r.round_number=1 and r.opened_at is null and w.lifecycle_state in ('proposed','picked')))
      and q.status='failed' and r.status not in ('settled','cancelled')
      and (q.worldlab_lease is null or q.available_at<=clock_timestamp());
  return found;
end $$;

revoke all on function public.claim_dreamcatcher_worldlab(integer),
  public.save_dreamcatcher_worldlab(uuid,uuid,jsonb,text,text,timestamptz),
  public.prepare_dreamcatcher_worldlab(uuid,uuid,jsonb),public.complete_dreamcatcher_worldlab(uuid,uuid,jsonb,jsonb),
  public.recover_dreamcatcher_with_worldlab(uuid) from public,anon,authenticated;
grant execute on function public.claim_dreamcatcher_worldlab(integer),
  public.save_dreamcatcher_worldlab(uuid,uuid,jsonb,text,text,timestamptz),
  public.prepare_dreamcatcher_worldlab(uuid,uuid,jsonb),public.complete_dreamcatcher_worldlab(uuid,uuid,jsonb,jsonb),
  public.recover_dreamcatcher_with_worldlab(uuid) to service_role;
commit;
