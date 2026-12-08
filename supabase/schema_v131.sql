-- Public Feed reads are served by the application through its server-only
-- service client. Keep anonymous Data API access and all write policies intact.
begin;
grant select on public.voyager_feed_entries,
  public.voyager_feed_likes,
  public.voyager_feed_view to service_role;
notify pgrst, 'reload schema';
commit;
