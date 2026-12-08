-- Accept registered reports while generation is paused. Requires v134 and the legacy intake tables.
begin;

grant insert on public.explore_replay_queue to service_role;

create function public.stage_registered_parallax_observation(p_user uuid,p_name text,p_description text,p_key uuid)
returns text language plpgsql security invoker set search_path=public as $$
declare room public.dreamcatchers; person public.voyager_profiles; wid text;
begin
  perform pg_advisory_xact_lock(770027);
  select world_id into wid from public.dreamcatcher_submissions where user_id=p_user and submission_key=p_key;
  if wid is not null then return wid; end if;

  select * into person from public.voyager_profiles where id=p_user and registered_at is not null;
  if person.id is null then raise exception 'Complete your registration to report a scene.'; end if;
  if p_key is null or coalesce(length(trim(p_name)),0) not between 1 and 80
    or coalesce(length(trim(p_description)),0) not between 20 and 2000 then raise exception 'Invalid observation.'; end if;
  select * into room from public.dreamcatchers where slug='bay-area-01' and is_public and status<>'offline' for update;
  if room.id is null then raise exception 'This Parallax Array is unavailable.'; end if;

  if exists(select 1 from public.dreamcatcher_jobs where submitted_by=p_user
    and orchestration='dreamcatcher_rounds' and status not in ('completed','withdrawn'))
    or exists(select 1 from public.worlds w join public.explore_replay_queue q on q.world_id=w.id
      where w.submitted_by=p_user and q.admitted_at is null) then
    raise exception 'Finish your current observation before reporting another scene.';
  end if;

  wid:=public.create_observation_world(p_user,trim(p_name),trim(p_name),trim(p_description),
    coalesce(nullif(trim(person.display_name),''),'Unknown Operative'),'#1a1a2e','#16213e',null,room.id);
  insert into public.explore_replay_queue(world_id,submitted_at) select id,submitted_at from public.worlds where id=wid;
  insert into public.dreamcatcher_submissions(user_id,submission_key,world_id) values(p_user,p_key,wid);
  return wid;
end $$;

revoke all on function public.stage_registered_parallax_observation(uuid,text,text,uuid) from public,anon,authenticated;
grant execute on function public.stage_registered_parallax_observation(uuid,text,text,uuid) to service_role;
notify pgrst, 'reload schema';
commit;
