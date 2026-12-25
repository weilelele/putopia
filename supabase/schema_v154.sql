-- Stop admitting reports during an upstream outage. Manual pauses are independent.
begin;
alter table public.dreamcatchers add column video_outage_since timestamptz;

create function public.worldlab_unavailable_videos(receipt jsonb)
returns text[] language sql immutable security invoker set search_path='' as $$
  select coalesce(array_agg(distinct v->>'videoId' order by v->>'videoId'),'{}')
  from jsonb_array_elements(case when jsonb_typeof(receipt->'videos')='array' then receipt->'videos' else '[]' end) v
  where receipt->>'status'='failed' and v->>'status'='failed' and v->'retryable'='true'
    and v->'waived'='false' and v->>'videoId' ~ '^vid_[0-9a-f]{12}$'
    and v#>>'{error,code}'='VIDEO_TASK_FAILED' and v#>>'{error,stage}'='video_poll'
    and v#>>'{error,message}' like '%upstream_unavailable%'
$$;

create function public.guard_worldlab_outage() returns trigger
language plpgsql security invoker set search_path='' as $$
declare r public.dreamcatcher_rounds;
begin
  select * into r from public.dreamcatcher_rounds where id=new.round_id;
  if r.explore_rules<>2 then return new; end if;
  if new.status='ready' and new.worldlab_state#>>'{outageRetry,sent}'='true' then
    -- Only a newly archived, explicitly requested probe can lift an automatic hold.
    update public.dreamcatchers set status='idle',video_outage_since=null,updated_at=now()
      where id=r.dreamcatcher_id and status='paused' and video_outage_since is not null
        and new.worldlab_state#>'{outageRetry,outage}' = to_jsonb(extract(epoch from video_outage_since));
  elsif new.status='failed' and new.available_at='infinity'
    and r.status in ('processing','awaiting_assets')
    and cardinality(public.worldlab_unavailable_videos(new.worldlab_state->'receipt'))>=2 then
    if (select count(*)=2 and bool_and(outage) from (
      select q.status='failed' and q.available_at='infinity'
        and cardinality(public.worldlab_unavailable_videos(q.worldlab_state->'receipt'))>=2 as outage
      from public.dreamcatcher_rounds x join public.dreamcatcher_generation_requests q on q.round_id=x.id
      where x.dreamcatcher_id=r.dreamcatcher_id and x.explore_rules=2 and x.processing_started_at is not null
      order by x.processing_started_at desc,x.id limit 2
    ) recent) then
      update public.dreamcatchers set status='paused',video_outage_since=now(),updated_at=now()
        where id=r.dreamcatcher_id and slug='bay-area-01' and status in ('processing','idle');
      if found then raise warning 'WorldLab upstream unavailable on consecutive searches. Admission paused, request=%',new.id; end if;
    end if;
  end if;
  return new;
end $$;

create trigger dreamcatcher_guard_video_outage after update of status on public.dreamcatcher_generation_requests
for each row when (new.status in ('failed','ready')) execute function public.guard_worldlab_outage();

-- Operator initiated, one original batch at a time. Persist the exact idempotency
-- key and video subset before any external call. Never schedule a whole backlog.
create function public.retry_worldlab_outage(p_request uuid) returns boolean
language plpgsql security invoker set search_path='' as $$
declare q public.dreamcatcher_generation_requests; ids text[]; outage timestamptz;
begin
  perform pg_advisory_xact_lock(770027);
  select g.* into q from public.dreamcatcher_generation_requests g
    join public.dreamcatcher_rounds r on r.id=g.round_id
    join public.worlds w on w.id=r.world_id
    where g.id=p_request and g.status='failed' and g.available_at='infinity' and g.worldlab_lease is null
      and r.status='provider_review' and r.explore_rules=2 and g.worldlab_state#>>'{retry,sent}'='true' and r.round_number=1
      and w.lifecycle_state='syncing' and g.result is null and g.worldlab_state->>'reviewPaused'='true'
      and g.worldlab_state->>'batchId'=g.worldlab_state#>>'{receipt,batchId}'
      and not (g.worldlab_state ? 'outageRetry') for update of g;
  if not found then return false; end if;
  ids:=public.worldlab_unavailable_videos(q.worldlab_state->'receipt');
  if cardinality(ids)<2 then return false; end if;
  select d.video_outage_since into outage from public.dreamcatchers d
    join public.dreamcatcher_rounds x on x.dreamcatcher_id=d.id where x.id=q.round_id;
  if exists(select from public.dreamcatcher_generation_requests g where g.worldlab_state ? 'outageRetry'
    and g.status in ('running','failed') and g.available_at<>'infinity') then return false; end if;
  update public.dreamcatcher_generation_requests set status='running',available_at=now(),last_error=null,
    worldlab_state=worldlab_state||jsonb_build_object('outageRetry',jsonb_build_object(
      'id','explore-recovery-'||q.id,'videoIds',ids,'outage',extract(epoch from outage),'sent',false))
    where id=q.id;
  return true;
end $$;
revoke all on function public.worldlab_unavailable_videos(jsonb), public.guard_worldlab_outage(),
  public.retry_worldlab_outage(uuid) from public,anon,authenticated;
grant execute on function public.worldlab_unavailable_videos(jsonb), public.guard_worldlab_outage(),
  public.retry_worldlab_outage(uuid) to service_role;
notify pgrst, 'reload schema';
commit;
