-- Align the publication guard with variable-length Explore voting (v145).
-- Production applied this guard as v149_explore_variable_round_graduation_guard
-- before the queue-curation migration took the v149 filename on main.
begin;

create or replace function public.guard_active_parallax_graduation()
returns trigger language plpgsql security invoker set search_path = public as $$
begin
  if new.lifecycle_state = 'stable' and old.lifecycle_state is distinct from new.lifecycle_state
    and exists (
      select 1 from public.dreamcatcher_jobs j
      cross join lateral (
        select r.status, r.explore_rules, r.round_number, r.feedback
        from public.dreamcatcher_rounds r
        where r.job_id = j.id
        order by r.explore_cycle desc, r.round_number desc
        limit 1
      ) latest
      where j.world_id = new.id and j.orchestration = 'dreamcatcher_rounds'
        and j.status not in ('completed', 'withdrawn')
        and not (
          latest.status = 'settled' and case
            when latest.explore_rules = 2 then case
              when jsonb_typeof(latest.feedback->'survivingAssetIds') = 'array'
                then jsonb_array_length(latest.feedback->'survivingAssetIds') = 1
              else false
            end
            else latest.round_number >= 3
          end
        )
    ) then
    raise exception 'This observation must finish its voting rounds before it can be published.';
  end if;
  return new;
end $$;

commit;
