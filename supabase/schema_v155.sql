-- Printed Antenna cards share one public destination. Requires v89.
begin;

create table public.antenna_card (
  singleton boolean primary key default true check (singleton),
  destination text not null default 'welcome'
    check (destination in ('welcome', 'archive', 'worlds', 'intel', 'devices', 'install'))
);
insert into public.antenna_card default values;

alter table public.antenna_card enable row level security;
revoke all on public.antenna_card from public, anon, authenticated;
grant select on public.antenna_card to anon, authenticated;
grant update (destination) on public.antenna_card to authenticated;

create policy read_card_destination on public.antenna_card
  for select to anon, authenticated using (true);
create policy edit_card_destination on public.antenna_card
  for update to authenticated
  using ((select public.effective_access_role()) = 'architect')
  with check ((select public.effective_access_role()) = 'architect');

commit;
