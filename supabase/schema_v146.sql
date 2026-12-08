-- Leave time for previewing archived signals before the ballot can open.
begin;

create function public.pace_dreamcatcher_search_previews() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if new.ready_at is not null and new.worldlab_state ? 'batchId' then
    -- A late receipt still gets a preview window. The normal queue clock
    -- moves this round back to awaiting_assets when the window ends.
    update public.dreamcatcher_rounds
    set presentation_ready_at = new.ready_at + interval '2 minutes', status = 'processing'
    where id = new.round_id and explore_rules = 2 and opened_at is null
      and status in ('processing', 'awaiting_assets')
      and presentation_ready_at < new.ready_at + interval '2 minutes';
  end if;
  return new;
end $$;

revoke all on function public.pace_dreamcatcher_search_previews() from public, anon, authenticated;
grant execute on function public.pace_dreamcatcher_search_previews() to service_role;

create trigger dreamcatcher_pace_search_previews
after update of status on public.dreamcatcher_generation_requests
for each row when (old.status is distinct from new.status and new.status = 'ready')
execute function public.pace_dreamcatcher_search_previews();

commit;
