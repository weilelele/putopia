-- Pre-stage original proposals without creating generation requests, publishing, or sending mail.
-- This additive migration can be applied before the Explore engine is deployed.
begin;
create table public.explore_replay_queue (
  world_id text primary key references public.worlds(id) on delete cascade,
  submitted_at timestamptz not null,
  search_minutes smallint not null default (10+floor(random()*21)::integer) check(search_minutes between 10 and 30),
  staged_at timestamptz not null default now(),
  admitted_at timestamptz
);
create index explore_replay_queue_pending on public.explore_replay_queue(submitted_at,world_id) where admitted_at is null;
alter table public.explore_replay_queue enable row level security;
revoke all on public.explore_replay_queue from public,anon,authenticated;
grant select,update on public.explore_replay_queue to service_role;

-- The database operator starts the campaign with an explicit historical cutoff.
create function public.stage_explore_replay_queue(p_cutoff timestamptz) returns integer
language plpgsql security invoker set search_path=public as $$
declare staged integer;
begin
  perform pg_advisory_xact_lock(770027);
  insert into public.explore_replay_queue(world_id,submitted_at)
    select w.id,w.submitted_at from public.worlds w
    join public.voyager_profiles p on p.id=w.submitted_by join auth.users u on u.id=w.submitted_by
    where p_cutoff is not null and w.submitted_at<=p_cutoff and w.is_test is not true
      and p.registered_at is not null and not coalesce(u.is_anonymous,false)
      and not exists(select 1 from public.world_final_assets a where a.world_id=w.id and nullif(a.url,'') is not null)
    order by w.submitted_at,w.id on conflict(world_id) do nothing;
  get diagnostics staged=row_count;
  return staged;
end $$;
revoke all on function public.stage_explore_replay_queue(timestamptz) from public,anon,authenticated,service_role;
commit;
