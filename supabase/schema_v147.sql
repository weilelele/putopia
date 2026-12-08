-- Feed comment targets. Apply before deploying the corresponding application.
-- Keep parent_id as the root post: existing pagination/counts/ownership are unchanged.
-- reply_to_id is a deliberate soft reference: deleting a comment must preserve other
-- people's replies and keep their original intent (rendered as unavailable).
-- The invoker trigger validates a visible, same-post target on INSERT.
-- No RLS policies or identity/attachment privileges are broadened.
begin;
alter table public.voyager_feed_entries add column reply_to_id uuid;
alter table public.voyager_feed_entries add constraint feed_reply_comment_target
 check (reply_to_id is null or (parent_id is not null and reply_to_id<>id));
create index voyager_feed_reply_target on public.voyager_feed_entries(reply_to_id) where reply_to_id is not null;
grant insert(reply_to_id) on public.voyager_feed_entries to authenticated;
create or replace function public.guard_voyager_feed_entry() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if TG_OP = 'UPDATE' then
    if new.id is distinct from old.id or new.creator_id is distinct from old.creator_id or new.author_id is distinct from old.author_id or new.parent_id is distinct from old.parent_id or new.reply_to_id is distinct from old.reply_to_id or new.image_path is distinct from old.image_path or new.created_at is distinct from old.created_at then
      raise exception 'Feed identity and attachment cannot be changed';
    end if;
    new.updated_at := clock_timestamp();
  else
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.creator_id::text, 97));
    if (select count(*) from public.voyager_feed_entries where creator_id = new.creator_id and created_at > now() - interval '1 minute') >= 20 then
      raise exception 'Please wait a minute before posting again';
    end if;
    if new.parent_id is not null and not exists(select 1 from public.voyager_feed_entries where id = new.parent_id and parent_id is null) then
      raise exception 'Reply target is unavailable';
    end if;
    if new.reply_to_id is not null then
      perform 1 from public.voyager_feed_entries
        where id=new.reply_to_id and parent_id=new.parent_id and id<>new.id;
      if not found then raise exception 'Reply comment is unavailable in this discussion'; end if;
    end if;
    new.created_at := clock_timestamp(); new.updated_at := new.created_at;
  end if;
  return new;
end;
$$;

create or replace view public.voyager_feed_view with (security_invoker = true) as
select e.id,e.author_id,e.parent_id,e.body,e.image_path,e.created_at,e.updated_at,
 p.display_name,p.avatar_url,p.role as author_role,
 (select count(*) from public.voyager_feed_likes l where l.entry_id=e.id and l.direction=1) as like_count,
 (select count(*) from public.voyager_feed_entries r where r.parent_id=e.id) as reply_count,
 exists(select 1 from public.voyager_feed_likes l where l.entry_id=e.id and l.user_id=(select auth.uid()) and l.direction=1) as liked,
 e.creator_id=(select auth.uid()) as can_manage,
 (select count(*) from public.voyager_feed_likes l where l.entry_id=e.id and l.direction=-1) as down_count,
 exists(select 1 from public.voyager_feed_likes l where l.entry_id=e.id and l.user_id=(select auth.uid()) and l.direction=-1) as downvoted,
 e.reply_to_id,t.author_id as reply_to_author_id,tp.display_name as reply_to_name,t.body as reply_to_body
from public.voyager_feed_entries e join public.voyager_profiles p on p.id=e.author_id
left join public.voyager_feed_entries t on t.id=e.reply_to_id and t.parent_id=e.parent_id
left join public.voyager_profiles tp on tp.id=t.author_id;
notify pgrst, 'reload schema';
commit;
