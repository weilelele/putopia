-- WorldLab rejected inputs leave the device queue and retain a private revision record.
begin;

alter table public.dreamcatcher_rounds drop constraint dreamcatcher_rounds_status_check,
  add constraint dreamcatcher_rounds_status_check check (status in (
    'waiting_capacity','queued','processing','awaiting_assets','voting_open',
    'awaiting_initiator_feedback','settled','cancelled','input_rejected'
  ));

create table public.dreamcatcher_input_reviews (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references public.dreamcatcher_rounds(id) on delete cascade,
  request_id text not null unique,
  findings jsonb not null check (jsonb_typeof(findings) = 'array'),
  needs_revision boolean not null,
  resolved_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  mail_status text not null check (mail_status in ('pending','sending','sent','failed','none')),
  mail_attempt integer not null default 0,
  mail_available_at timestamptz not null default clock_timestamp(),
  mail_lease uuid,
  mail_sent_at timestamptz,
  mail_provider_id text,
  mail_error text
);
create unique index dreamcatcher_input_reviews_open on public.dreamcatcher_input_reviews(round_id) where resolved_at is null;
create index dreamcatcher_input_reviews_mail on public.dreamcatcher_input_reviews(mail_available_at,id)
  where resolved_at is null and mail_status in ('pending','sending');
alter table public.dreamcatcher_input_reviews enable row level security;
revoke all on public.dreamcatcher_input_reviews from public,anon,authenticated;
grant all on public.dreamcatcher_input_reviews to service_role;

create function public.reject_dreamcatcher_worldlab_input(p_request uuid,p_lease uuid,p_findings jsonb)
returns boolean language plpgsql security invoker set search_path=public as $$
declare q public.dreamcatcher_generation_requests; r public.dreamcatcher_rounds; needs_edit boolean;
begin
  perform pg_advisory_xact_lock(770027);
  select * into q from public.dreamcatcher_generation_requests where id=p_request for update;
  if q.id is null or p_lease is null or q.worldlab_lease is distinct from p_lease
    or q.status not in ('pending','running','failed') or not (q.worldlab_state ? 'payload') then return false; end if;
  select * into strict r from public.dreamcatcher_rounds where id=q.round_id;
  if r.status not in ('waiting_capacity','queued','processing','awaiting_assets') or r.task_id is not null then return false; end if;
  if jsonb_typeof(p_findings) is distinct from 'array' then raise exception 'Invalid input review'; end if;
  select exists(select 1 from jsonb_array_elements(p_findings) f
    where f->>'source'='worldDescription' and f->>'field'='worldDescription' and f->>'candidateId' is null) into needs_edit;

  insert into public.dreamcatcher_input_reviews(round_id,request_id,findings,needs_revision,mail_status)
    values(r.id,q.worldlab_state->'payload'->>'requestId',p_findings,needs_edit,case when needs_edit then 'pending' else 'none' end);
  update public.dreamcatcher_generation_requests set status='cancelled',available_at='infinity',worldlab_lease=null,
    last_error='WorldLab INPUT_REJECTED' where id=q.id;
  update public.dreamcatcher_rounds set status='input_rejected' where id=r.id;
  update public.dreamcatcher_jobs set status='awaiting_dispatch',estimated_ready_at=null,updated_at=clock_timestamp() where id=r.job_id;
  update public.worlds set scan_until=null where id=r.world_id;
  return true;
end $$;

create function public.revise_dreamcatcher_observation(p_user uuid,p_world text,p_review uuid,p_description text)
returns boolean language plpgsql security invoker set search_path=public as $$
declare r public.dreamcatcher_rounds; w public.worlds; reviewed public.dreamcatcher_input_reviews; revised_at timestamptz;
begin
  perform pg_advisory_xact_lock(770027);
  select * into w from public.worlds where id=p_world and submitted_by=p_user for update;
  if not found or w.lifecycle_state<>'syncing' then return false; end if;
  select * into reviewed from public.dreamcatcher_input_reviews where id=p_review and needs_revision;
  if not found then return false; end if;
  select * into r from public.dreamcatcher_rounds where id=reviewed.round_id and world_id=p_world and initiator_id=p_user;
  if not found then return false; end if;
  -- A replay of a successful save reports success without enqueuing a second request.
  if reviewed.resolved_at is not null then return trim(p_description)=w.description and r.status<>'input_rejected'; end if;
  if r.status<>'input_rejected' or not exists(select 1 from public.dreamcatcher_jobs
    where id=r.job_id and submitted_by=p_user and status='awaiting_dispatch') then return false; end if;
  if coalesce(length(trim(p_description)),0) not between 20 and 2000 or trim(p_description)=trim(w.description) then return false; end if;

  revised_at:=clock_timestamp();
  update public.worlds set description=trim(p_description) where id=w.id;
  update public.dreamcatcher_input_reviews set resolved_at=revised_at where id=p_review;
  if r.explore_rules=1 then
    -- Legacy rounds cannot rejoin the shared queue. Start a current Explore run,
    -- retaining the legacy rounds and any votes as history.
    if not public.queue_explore_replay(w.id,revised_at) then raise exception 'Could not queue the revised legacy observation'; end if;
    return true;
  end if;
  delete from public.dreamcatcher_generation_requests where round_id=r.id and status='cancelled';
  update public.dreamcatcher_rounds set status='waiting_capacity',requested_at=revised_at,queued_at=null,
    processing_started_at=null,presentation_ready_at=null where id=r.id;
  update public.dreamcatcher_jobs set queued_at=revised_at,processing_started_at=null,updated_at=revised_at where id=r.job_id;
  perform public.dreamcatcher_enqueue_generation(r.id);
  return true;
end $$;

create function public.claim_dreamcatcher_revision_mail() returns jsonb
language plpgsql security invoker set search_path=public as $$
declare review public.dreamcatcher_input_reviews; r public.dreamcatcher_rounds; w public.worlds;
begin
  perform pg_advisory_xact_lock(770027);
  update public.dreamcatcher_input_reviews set mail_status='failed',mail_lease=null,mail_error='Delivery lease expired'
    where resolved_at is null and mail_status='sending' and mail_available_at<=clock_timestamp() and mail_attempt>=3;
  select x.* into review from public.dreamcatcher_input_reviews x
    join public.dreamcatcher_rounds y on y.id=x.round_id join public.worlds z on z.id=y.world_id
    where x.resolved_at is null and x.needs_revision and x.mail_status in ('pending','sending')
      and x.mail_attempt<3 and x.mail_available_at<=clock_timestamp() and y.status='input_rejected'
      and z.submitted_by=y.initiator_id and z.lifecycle_state='syncing'
    order by x.mail_available_at,x.id limit 1 for update of x skip locked;
  if not found then return null; end if;
  update public.dreamcatcher_input_reviews set mail_status='sending',mail_attempt=mail_attempt+1,
    mail_lease=gen_random_uuid(),mail_available_at=clock_timestamp()+interval '5 minutes'
    where id=review.id returning * into review;
  select * into strict r from public.dreamcatcher_rounds where id=review.round_id;
  select * into strict w from public.worlds where id=r.world_id;
  return jsonb_build_object('reviewId',review.id,'leaseToken',review.mail_lease,'initiatorId',r.initiator_id,
    'worldId',w.id,'worldName',w.name);
end $$;

create function public.finish_dreamcatcher_revision_mail(p_review uuid,p_lease uuid,p_provider text,p_error text)
returns boolean language plpgsql security invoker set search_path=public as $$
begin
  update public.dreamcatcher_input_reviews set
    mail_status=case when p_error is null then 'sent' when mail_attempt<3 then 'pending' else 'failed' end,
    mail_lease=null,mail_available_at=clock_timestamp()+interval '5 minutes',
    mail_sent_at=case when p_error is null then clock_timestamp() else null end,
    mail_provider_id=p_provider,mail_error=left(p_error,500)
    where id=p_review and mail_status='sending' and mail_lease=p_lease;
  return found;
end $$;

revoke all on function public.reject_dreamcatcher_worldlab_input(uuid,uuid,jsonb),
  public.revise_dreamcatcher_observation(uuid,text,uuid,text),public.claim_dreamcatcher_revision_mail(),
  public.finish_dreamcatcher_revision_mail(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.reject_dreamcatcher_worldlab_input(uuid,uuid,jsonb),
  public.revise_dreamcatcher_observation(uuid,text,uuid,text),public.claim_dreamcatcher_revision_mail(),
  public.finish_dreamcatcher_revision_mail(uuid,uuid,text,text) to service_role;

notify pgrst, 'reload schema';
commit;
