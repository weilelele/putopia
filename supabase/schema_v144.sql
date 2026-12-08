-- Keep legacy membership checks while honoring registered participation in the shared Explore queue.
begin;

create or replace function membership_private.require_parallax_member() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid;
  explore_round uuid;
  rules integer;
  registered_explore boolean;
begin
  if tg_table_name = 'dreamcatcher_jobs' then
    actor := new.submitted_by;
    registered_explore := new.orchestration = 'dreamcatcher_rounds'
      and new.status = 'awaiting_dispatch'
      and exists (
        select 1 from public.explore_replay_queue q
        join public.worlds w on w.id = q.world_id
        join public.dreamcatchers d on d.id = new.dreamcatcher_id
        where q.world_id = new.world_id and q.admitted_at is null
          and w.submitted_by = actor and w.is_test is not true
          and d.slug = 'bay-area-01' and d.is_public
      );
  else
    select r.id, r.explore_rules into explore_round, rules
    from public.dreamcatcher_rounds r where r.task_id = new.task_id;
    if not found then return new; end if;
    actor := new.user_id;
    registered_explore := rules = 2
      and current_setting('app.dreamcatcher_response', true) = explore_round::text;
  end if;

  if registered_explore then
    if not exists (
      select 1 from public.voyager_profiles p join auth.users u on u.id = p.id
      where p.id = actor and p.registered_at is not null and not coalesce(u.is_anonymous, false)
    ) then
      raise exception using errcode = '42501', message = 'Complete your registration to use Explore.';
    end if;
  elsif coalesce(membership_private.access_role_for(actor), 'guest') not in ('voyager', 'architect') then
    raise exception using errcode = '42501', message = 'Voyager membership is required to use the Parallax Array.';
  end if;
  return new;
end $$;

revoke all on function membership_private.require_parallax_member() from public, anon, authenticated;

commit;
