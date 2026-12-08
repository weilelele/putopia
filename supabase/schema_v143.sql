-- Durable Initiation / shipment updates. Additive; no historical notification backfill.
-- v119 is already used in production; v141 follows the live v140 migration.
-- Only verified server actions may list or acknowledge updates for an account.
begin;

create table public.initiation_updates (
 id uuid primary key default gen_random_uuid(),
 version bigint generated always as identity unique,
 user_id uuid references public.voyager_profiles(id) on delete cascade,
 source_key text not null,
 kind text not null check(kind in ('initiation','package')),
 section text not null check(section in ('intro','pack_1','pack_2','pack_3','pack_4')),
 summary text not null check(length(summary) between 1 and 80),
 detail text,
 publication_key text unique,
 published_by uuid references public.voyager_profiles(id),
 created_at timestamptz not null default clock_timestamp(),
 check((user_id is not null and publication_key is null and published_by is null)
   or (user_id is null and kind='initiation' and publication_key is not null and published_by is not null and detail is not null and length(trim(detail)) between 1 and 2000))
);
create index initiation_updates_source_idx on public.initiation_updates(user_id,source_key,version desc);
create index initiation_updates_publisher_idx on public.initiation_updates(published_by) where published_by is not null;

create table public.initiation_update_reads (
 user_id uuid not null references public.voyager_profiles(id) on delete cascade,
 update_id uuid not null references public.initiation_updates(id) on delete cascade,
 read_at timestamptz not null default clock_timestamp(),
 primary key(user_id,update_id)
);
create index initiation_update_reads_update_idx on public.initiation_update_reads(update_id);
alter table public.initiation_updates enable row level security;
alter table public.initiation_update_reads enable row level security;
revoke all on public.initiation_updates,public.initiation_update_reads from public,anon,authenticated;
grant all on public.initiation_updates,public.initiation_update_reads to service_role;
revoke all on sequence public.initiation_updates_version_seq from public,anon,authenticated;
grant usage,select on sequence public.initiation_updates_version_seq to service_role;

-- Bind each rendered source snapshot to its exact immutable event, so a stale
-- page cannot acknowledge a newer update that arrived during navigation.
alter table public.initiation_shipments add column notification_revision uuid;
alter table public.initiation_members add column notification_revision uuid;
alter table public.initiation_entitlements add column notification_revision uuid;

create function public.queue_initiation_shipment_update() returns trigger
language plpgsql security invoker set search_path=public,pg_temp as $$
declare event_id uuid; message text;
begin
 if tg_op='INSERT' then
  if new.status='planned' then return new; end if;
 elsif row(new.status,new.tracking_url,new.tracking_number) is not distinct from row(old.status,old.tracking_url,old.tracking_number) then
  return new;
 end if;
 if tg_op='UPDATE' and new.status=old.status then
  message:='Pack '||new.position||' tracking updated';
 else
  message:='Pack '||new.position||case new.status when 'planned' then ' awaiting dispatch' when 'preparing' then ' preparing' when 'dispatched' then ' shipped' when 'delivered' then ' delivered' when 'canceled' then ' canceled' end;
 end if;
 insert into initiation_updates(user_id,source_key,kind,section,summary)
 values(new.user_id,'package:'||new.id::text,'package','pack_'||new.position,message) returning id into event_id;
 new.notification_revision:=event_id;
 return new;
end $$;
create trigger initiation_shipment_update before insert or update on public.initiation_shipments
 for each row execute function public.queue_initiation_shipment_update();

create function public.queue_initiation_account_update() returns trigger
language plpgsql security invoker set search_path=public,pg_temp as $$
declare event_id uuid; message text;
begin
 if tg_table_name='initiation_members' then
  if tg_op='UPDATE' and row(new.active,new.source,new.order_id) is not distinct from row(old.active,old.source,old.order_id) then return new; end if;
  message:=case when not new.active then 'Initiation access updated'
   when tg_op='INSERT' and new.source='paid' then 'Initiation confirmed'
   when tg_op='INSERT' then 'Membership registered'
   else 'Initiation updated' end;
 else
  -- A new entitlement accompanies membership confirmation; do not duplicate it.
  if tg_op='INSERT' then return new; end if;
  if new.active is not distinct from old.active then return new; end if;
  message:='Initiation access updated';
 end if;
 insert into initiation_updates(user_id,source_key,kind,section,summary)
 values(new.user_id,'account','initiation','intro',message) returning id into event_id;
 new.notification_revision:=event_id;
 return new;
end $$;
create trigger initiation_member_update before insert or update on public.initiation_members
 for each row execute function public.queue_initiation_account_update();
create trigger initiation_entitlement_update before insert or update on public.initiation_entitlements
 for each row execute function public.queue_initiation_account_update();

create function public.list_initiation_updates(p_user uuid) returns jsonb
language sql stable security invoker set search_path=public,pg_temp as $$
 with latest as (
  select distinct on (u.source_key) u.* from initiation_updates u
  where (u.user_id=p_user or u.user_id is null)
   and exists(select 1 from voyager_profiles p where p.id=p_user and p.registered_at is not null and p.account_kind='human')
  order by u.source_key,u.version desc
 )
 select coalesce(jsonb_agg(jsonb_build_object('id',u.id,'kind',u.kind,'section',u.section,'summary',u.summary,
  'detail',u.detail,'personal',u.user_id is not null,'createdAt',u.created_at) order by u.version desc),'[]'::jsonb)
 from latest u where not exists(select 1 from initiation_update_reads r where r.user_id=p_user and r.update_id=u.id)
 and (u.user_id is null
  or exists(select 1 from initiation_shipments s where s.user_id=p_user and s.notification_revision=u.id)
  or exists(select 1 from initiation_members m where m.user_id=p_user and m.notification_revision=u.id)
  or exists(select 1 from initiation_entitlements e where e.user_id=p_user and e.notification_revision=u.id));
$$;

create function public.read_initiation_updates(p_user uuid,p_updates uuid[]) returns uuid[]
language plpgsql security invoker set search_path=public,pg_temp as $$
begin
 if coalesce(cardinality(p_updates),0) not between 1 and 20 then return '{}'::uuid[]; end if;
 if not exists(select 1 from voyager_profiles where id=p_user and registered_at is not null and account_kind='human') then return '{}'::uuid[]; end if;
 insert into initiation_update_reads(user_id,update_id)
 select p_user,u.id from initiation_updates u where u.id=any(p_updates) and (u.user_id=p_user or u.user_id is null)
 on conflict do nothing;
 return array(select r.update_id from initiation_update_reads r where r.user_id=p_user and r.update_id=any(p_updates));
end $$;

-- Explicit publication is required for content changes. Ordinary deployments,
-- inventory counts and edits that have not been published never make a badge.
create function public.publish_initiation_update(p_actor uuid,p_revision text,p_section text,p_summary text,p_detail text) returns uuid
language plpgsql security invoker set search_path=public,pg_temp as $$
declare event_id uuid; existing initiation_updates;
begin
 if not exists(select 1 from voyager_profiles where id=p_actor and role='architect' and account_kind='human' and registered_at is not null) then raise exception 'Human Architect required'; end if;
 if p_revision is null or length(trim(p_revision)) not between 1 and 120 or p_section not in ('intro','pack_1','pack_2','pack_3','pack_4')
  or p_summary is null or length(trim(p_summary)) not between 1 and 80 or p_detail is null or length(trim(p_detail)) not between 1 and 2000 then raise exception 'Invalid published update'; end if;
 perform pg_advisory_xact_lock(hashtextextended('initiation-content:'||p_section,0));
 select * into existing from initiation_updates where publication_key=trim(p_revision);
 if existing.id is not null then
  if row(existing.section,existing.summary,existing.detail) is distinct from row(p_section,trim(p_summary),trim(p_detail)) then raise exception 'Publication revision already exists'; end if;
  return existing.id;
 end if;
 insert into initiation_updates(source_key,kind,section,summary,detail,publication_key,published_by)
 values('content:'||p_section,'initiation',p_section,trim(p_summary),trim(p_detail),trim(p_revision),p_actor) returning id into event_id;
 return event_id;
end $$;

revoke all on function public.queue_initiation_shipment_update(),public.queue_initiation_account_update(),public.list_initiation_updates(uuid),public.read_initiation_updates(uuid,uuid[]),public.publish_initiation_update(uuid,text,text,text,text) from public,anon,authenticated;
grant execute on function public.queue_initiation_shipment_update(),public.queue_initiation_account_update(),public.list_initiation_updates(uuid),public.read_initiation_updates(uuid,uuid[]),public.publish_initiation_update(uuid,text,text,text,text) to service_role;
notify pgrst,'reload schema';
commit;
