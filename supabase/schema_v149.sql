-- One snapshot for the Bay Area queue, its counts and an optional viewer's reports.
-- Read only. Call through the server after verifying the viewer's identity.
begin;

create index if not exists dreamcatcher_rounds_active_job_order
  on public.dreamcatcher_rounds(job_id, round_number desc, id desc)
  where status not in ('settled', 'cancelled');

create function public.read_parallax_queue(
  p_viewer uuid default null,
  p_observation text default null,
  p_offset integer default 0,
  p_limit integer default 3,
  p_version text default null
) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with bay as (
    select id, slug, code, name, city, location, time_zone, status, round_duration_minutes,
      queue_capacity, camera_image_path
    from public.dreamcatchers where slug = 'bay-area-01' and is_public
  ), staged as (
    select q.world_id, q.world_id as id, q.world_id as order_id, q.submitted_at as queued_at,
      'awaiting_dispatch'::text as status, 'waiting_capacity'::text as round_status,
      true as shared, q.priority_report as priority, null::timestamptz as search_started_at
    from public.explore_replay_queue q where q.admitted_at is null
  ), jobs as (
    select j.world_id, j.id::text as id, coalesce(r.id, j.id)::text as order_id,
      coalesce(r.queued_at, r.requested_at, j.queued_at) as queued_at,
      j.status::text, r.status::text as round_status, coalesce(r.explore_rules = 2, false) as shared,
      false as priority, case when r.status in ('processing', 'awaiting_assets') then r.processing_started_at end as search_started_at,
      j.submitted_by
    from public.dreamcatcher_jobs j
    join public.dreamcatchers d on d.id = j.dreamcatcher_id and d.is_public
    left join lateral (
      select id, status, queued_at, requested_at, processing_started_at, explore_rules
      from public.dreamcatcher_rounds
      where job_id = j.id and status not in ('settled', 'cancelled')
      order by round_number desc, id desc limit 1
    ) r on true
    where j.status in ('queued', 'processing', 'awaiting_dispatch', 'awaiting_vote', 'returning')
      and not exists (select 1 from staged s where s.world_id = j.world_id)
  ), pending as (
    select world_id, id, order_id, queued_at, status, round_status, shared, priority, search_started_at
    from jobs where round_status in ('queued', 'processing')
      or (shared and round_status in ('waiting_capacity', 'awaiting_assets'))
      or (round_status is null and status in ('queued', 'processing', 'returning'))
    union all
    select * from staged
  ), ranked as (
    select *, row_number() over (order by active desc, priority desc, queued_at, order_id) as position
    from (
      select *, coalesce(round_status = 'processing' or (shared and round_status = 'awaiting_assets'), status = 'processing') as active
      from pending
    ) ordered
  ), stats as (
    select count(*)::integer as total, count(*) filter (where active)::integer as active_count,
      (coalesce(bool_or(shared and round_status = 'awaiting_assets'), false) or
        ((select exists (select 1 from staged)) and not coalesce(bool_or(shared and round_status = 'processing'), false))) as awaiting,
      md5(coalesce(string_agg(row(id, order_id, active, priority, queued_at)::text, ',' order by position), '')) as version
    from ranked
  ), snapshot as (
    select *, case when active_count = 0 and awaiting and total > 0 then 1 else active_count end as processing,
      greatest(coalesce(p_offset, 0), 0) as page_offset,
      greatest(1, least(20, coalesce(p_limit, 3))) as page_size,
      p_version is not null and p_version <> version as changed
    from stats
  ), mine as (
    select world_id, id, order_id, queued_at, status, round_status, shared, priority, search_started_at
    from jobs where submitted_by = p_viewer
    union all
    select s.* from staged s join public.worlds w on w.id = s.world_id and w.submitted_by = p_viewer
  ), selected as (
    select r.world_id, r.id, r.order_id, r.queued_at, r.status, r.round_status, r.shared, r.priority, r.search_started_at,
      r.position, false as own
    from ranked r cross join snapshot s
    where (not s.changed and r.position > s.page_offset and r.position <= s.page_offset::bigint + s.page_size)
      or (s.page_offset = 0 and (r.position = s.processing::bigint + 1 or (r.position = 1 and s.processing > 0)))
    union all
    select m.*, null::bigint, true from mine m where coalesce(p_offset, 0) = 0
  ), items as (
    select s.*, jsonb_build_object('id', s.id, 'worldId', s.world_id,
      'title', coalesce(w.name, case when s.id = s.world_id then 'Untitled proposal' else 'Untitled world' end),
      'status', s.status, 'roundStatus', s.round_status, 'queuedAt', s.queued_at,
      'queueOrderId', s.order_id, 'sharedQueue', s.shared, 'priorityReport', s.priority,
      'searchStartedAt', s.search_started_at) as item
    from selected s left join public.worlds w on w.id = s.world_id
  )
  select jsonb_build_object(
    'room', (select to_jsonb(bay) from bay),
    'version', s.version, 'changed', s.changed, 'total', s.total, 'processing', s.processing, 'awaitingWorldLab', s.awaiting,
    'entries', coalesce((select jsonb_agg(i.item order by i.position) from items i
      where not s.changed and i.position > s.page_offset and i.position <= s.page_offset::bigint + s.page_size), '[]'::jsonb),
    'current', (select i.item from items i where i.position = 1 and s.processing > 0),
    'next', (select i.item from items i where i.position = s.processing::bigint + 1),
    'myObservations', coalesce((select jsonb_agg(i.item order by i.queued_at, i.order_id) from items i where i.own), '[]'::jsonb),
    'observationQueued', p_observation is not null and (
      exists (select 1 from pending where world_id = p_observation) or exists (select 1 from mine where world_id = p_observation)),
    'activeWorld', case when s.page_offset = 0 and p_viewer is not null then coalesce(
      (select j.world_id from public.dreamcatcher_jobs j where j.submitted_by = p_viewer and j.orchestration = 'dreamcatcher_rounds'
        and j.status not in ('completed', 'withdrawn') order by j.queued_at, j.id limit 1),
      (select m.world_id from mine m where m.id = m.world_id order by m.queued_at, m.order_id limit 1)) end
  ) from snapshot s;
$$;
revoke all on function public.read_parallax_queue(uuid,text,integer,integer,text) from public, anon, authenticated;
grant execute on function public.read_parallax_queue(uuid,text,integer,integer,text) to service_role;

commit;
