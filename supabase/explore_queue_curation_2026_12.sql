-- Curate the Explore queue (docs/operations/explore-queue-curation-2026-12-10.zh.md).
-- Requires schema_v149. Ranks 129 pending reports with a highlight every seven positions,
-- and withdraws 12 junk, duplicate or unsuitable reports from the queue (worlds are kept).
-- Undo with explore_queue_curation_2026_12.rollback.sql.
begin;

select pg_advisory_xact_lock(770027);

create table public.explore_queue_curation_2026_12_queue as
  select * from public.explore_replay_queue where admitted_at is null;
create table public.explore_queue_curation_2026_12_jobs as
  select id, status, updated_at from public.dreamcatcher_jobs
  where world_id in ('PROP-MQN397HM', 'PROP-MQUP57U6', 'PROP-MUQKK0PO', 'PROP-MUSXXZXO', 'PROP-MVCXSUHG', 'PROP-MW8WHDA5', 'PROP-MWEFUE0H', 'PROP-MWPBDBXX', 'PROP-MWPXLIE4', 'PROP-MTKQR645', 'PROP-MVUYDA7I', 'PROP-MWV15DKL') and status not in ('completed', 'withdrawn');
create table public.explore_queue_curation_2026_12_rounds as
  select id, status from public.dreamcatcher_rounds
  where world_id in ('PROP-MQN397HM', 'PROP-MQUP57U6', 'PROP-MUQKK0PO', 'PROP-MUSXXZXO', 'PROP-MVCXSUHG', 'PROP-MW8WHDA5', 'PROP-MWEFUE0H', 'PROP-MWPBDBXX', 'PROP-MWPXLIE4', 'PROP-MTKQR645', 'PROP-MVUYDA7I', 'PROP-MWV15DKL') and status not in ('settled', 'cancelled');
create table public.explore_queue_curation_2026_12_requests as
  select q.id, q.status from public.dreamcatcher_generation_requests q
  join public.dreamcatcher_rounds r on r.id = q.round_id
  where r.world_id in ('PROP-MQN397HM', 'PROP-MQUP57U6', 'PROP-MUQKK0PO', 'PROP-MUSXXZXO', 'PROP-MVCXSUHG', 'PROP-MW8WHDA5', 'PROP-MWEFUE0H', 'PROP-MWPBDBXX', 'PROP-MWPXLIE4', 'PROP-MTKQR645', 'PROP-MVUYDA7I', 'PROP-MWV15DKL') and q.status <> 'cancelled';
revoke all on public.explore_queue_curation_2026_12_queue, public.explore_queue_curation_2026_12_jobs,
  public.explore_queue_curation_2026_12_rounds, public.explore_queue_curation_2026_12_requests
  from public, anon, authenticated;

-- Reports admitted since the export simply keep their place on the device.
update public.explore_replay_queue q set queue_rank = c.queue_rank, curated_highlight = c.highlight
from (values
  ('PROP-MQSHNE9M', 1000, true),
  ('PROP-MQL0YXCY', 2000, false),
  ('PROP-MQLPICD3', 3000, false),
  ('PROP-MQMF9427', 4000, false),
  ('PROP-MQMG70PB', 5000, false),
  ('PROP-MQMGQI4Q', 6000, false),
  ('PROP-MQMTUIE7', 7000, false),
  ('PROP-MQVXCGO6', 8000, true),
  ('PROP-MQN64UI6', 9000, false),
  ('PROP-MQO5H0SS', 10000, false),
  ('PROP-MQOJS87U', 11000, false),
  ('PROP-MQOLVKXB', 12000, false),
  ('PROP-MQONCU87', 13000, false),
  ('PROP-MQOO5WJ2', 14000, false),
  ('PROP-MR1C0O48', 15000, true),
  ('PROP-MQOOTIR7', 16000, false),
  ('PROP-MQOS1I90', 17000, false),
  ('PROP-MQP9O8IQ', 18000, false),
  ('PROP-MQPKX2HQ', 19000, false),
  ('PROP-MQPVD8QJ', 20000, false),
  ('PROP-MQQ4ZF0Q', 21000, false),
  ('PROP-MR1A17GQ', 22000, true),
  ('PROP-MQOQ5OLY', 23000, false),
  ('PROP-MQQCYZLD', 24000, false),
  ('PROP-MQQYTMKH', 25000, false),
  ('PROP-MQR0IKLV', 26000, false),
  ('PROP-MQRBO5QA', 27000, false),
  ('PROP-MQRPIOBG', 28000, false),
  ('PROP-MQMRQCWL', 29000, true),
  ('PROP-MQSB61S6', 30000, false),
  ('PROP-MQU5QLWB', 31000, false),
  ('PROP-MQUGBLBE', 32000, false),
  ('PROP-MQV693T1', 33000, false),
  ('PROP-MQWP855K', 34000, false),
  ('PROP-MQWZEA2T', 35000, false),
  ('PROP-MQZD8FGZ', 36000, true),
  ('PROP-MQY02LQG', 37000, false),
  ('PROP-MQY5X7YE', 38000, false),
  ('PROP-MQYINHYW', 39000, false),
  ('PROP-MQYMFKJG', 40000, false),
  ('PROP-MQYR0185', 41000, false),
  ('PROP-MQZ220ID', 42000, false),
  ('PROP-MURNPESR', 43000, true),
  ('PROP-MR16368U', 44000, false),
  ('PROP-MR16FGKA', 45000, false),
  ('PROP-MR1KO4D7', 46000, false),
  ('PROP-MR21XYTG', 47000, false),
  ('PROP-MR2LP9MD', 48000, false),
  ('PROP-MR2N2EZN', 49000, false),
  ('PROP-MQUJORLI', 50000, true),
  ('PROP-MR1Q1IS3', 51000, false),
  ('PROP-MR344MRM', 52000, false),
  ('PROP-MR3FREUW', 53000, false),
  ('PROP-MR3HB7PN', 54000, false),
  ('PROP-MR44VYV5', 55000, false),
  ('PROP-MR7D2N2P', 56000, false),
  ('PROP-MQQ50XPI', 57000, true),
  ('PROP-MR1Z73DX', 58000, false),
  ('PROP-MR45A71B', 59000, false),
  ('PROP-MR4Z8X75', 60000, false),
  ('PROP-MUAO3GG8', 61000, false),
  ('PROP-BBAC0FDEA6EE464D8F746FB425394EE6', 62000, false),
  ('PROP-MULNWFCB', 63000, false),
  ('PROP-MVZLXC7T', 64000, true),
  ('PROP-MR6Y46VP', 65000, false),
  ('PROP-MUMYTWBM', 66000, false),
  ('PROP-MUN9JI0P', 67000, false),
  ('PROP-MUP5MVWB', 68000, false),
  ('PROP-MUQYEPFX', 69000, false),
  ('PROP-MURWW0V3', 70000, false),
  ('PROP-MQV16FZ0', 71000, true),
  ('PROP-MRJ3F43G', 72000, false),
  ('PROP-MUMYWXIN', 73000, false),
  ('PROP-MUP6XATI', 74000, false),
  ('PROP-MUSK8EB5', 75000, false),
  ('PROP-MUSZAKNS', 76000, false),
  ('PROP-MUT0GXBY', 77000, false),
  ('PROP-MQPYWNXH', 78000, true),
  ('PROP-MUSLIW44', 79000, false),
  ('PROP-MUTOJ3AN', 80000, false),
  ('PROP-MUTQU6KA', 81000, false),
  ('PROP-MUTYD0SN', 82000, false),
  ('PROP-MUU6YWKH', 83000, false),
  ('PROP-MUUD4ERU', 84000, false),
  ('PROP-MQOKJ6CU', 85000, true),
  ('PROP-MUTP3I50', 86000, false),
  ('PROP-MUVU9YSN', 87000, false),
  ('PROP-MUYRYVWW', 88000, false),
  ('PROP-MVC95RFR', 89000, false),
  ('PROP-MVCRXFM1', 90000, false),
  ('PROP-MVD48F0M', 91000, false),
  ('PROP-MQL8CD97', 92000, true),
  ('PROP-MUTQAT14', 93000, false),
  ('PROP-MUYXSYQ0', 94000, false),
  ('PROP-MV9F9PEF', 95000, false),
  ('PROP-MVDOPXVE', 96000, false),
  ('PROP-MVE0THS1', 97000, false),
  ('PROP-MVG17US8', 98000, false),
  ('PROP-MR1PDDPY', 99000, true),
  ('PROP-MVBPV6M3', 100000, false),
  ('PROP-MVW5X20U', 101000, false),
  ('PROP-MVYKVLZR', 102000, false),
  ('PROP-MVZKKCW8', 103000, false),
  ('PROP-MVZKTIT2', 104000, false),
  ('PROP-MVZQ409I', 105000, false),
  ('PROP-MR38P3AW', 106000, true),
  ('PROP-MVZQLGPJ', 107000, false),
  ('PROP-MVZYXESX', 108000, false),
  ('PROP-MW0D2WH0', 109000, false),
  ('PROP-MW29X800', 110000, false),
  ('PROP-MW2B6YEG', 111000, false),
  ('PROP-MW4ASTLY', 112000, false),
  ('PROP-MQZ0M1JT', 113000, true),
  ('PROP-MW0DALN7', 114000, false),
  ('PROP-MW4K5GC0', 115000, false),
  ('PROP-MW7IC5QJ', 116000, false),
  ('PROP-MW7ROKIB', 117000, false),
  ('PROP-MWE633RQ', 118000, false),
  ('PROP-MWI9N0GW', 119000, false),
  ('PROP-MWEFVLCK', 120000, true),
  ('PROP-MWI9ZNCC', 121000, false),
  ('PROP-MWJP19XH', 122000, false),
  ('PROP-MWOMY81H', 123000, false),
  ('PROP-MWQJ4MPI', 124000, false),
  ('PROP-MWTNPSVR', 125000, false),
  ('PROP-MX9LDWPG', 126000, false),
  ('PROP-MWPXTMDP', 127000, false),
  ('PROP-MWZZQPD0', 128000, false),
  ('PROP-MX9LFBXG', 129000, false)
) as c(world_id, queue_rank, highlight)
where q.world_id = c.world_id and q.admitted_at is null;

-- Withdrawal frees the author's report slot; the next scheduler run cancels any old rounds.
delete from public.explore_replay_queue where world_id in ('PROP-MQN397HM', 'PROP-MQUP57U6', 'PROP-MUQKK0PO', 'PROP-MUSXXZXO', 'PROP-MVCXSUHG', 'PROP-MW8WHDA5', 'PROP-MWEFUE0H', 'PROP-MWPBDBXX', 'PROP-MWPXLIE4', 'PROP-MTKQR645', 'PROP-MVUYDA7I', 'PROP-MWV15DKL') and admitted_at is null;
update public.dreamcatcher_jobs set status = 'withdrawn', updated_at = now()
  where world_id in ('PROP-MQN397HM', 'PROP-MQUP57U6', 'PROP-MUQKK0PO', 'PROP-MUSXXZXO', 'PROP-MVCXSUHG', 'PROP-MW8WHDA5', 'PROP-MWEFUE0H', 'PROP-MWPBDBXX', 'PROP-MWPXLIE4', 'PROP-MTKQR645', 'PROP-MVUYDA7I', 'PROP-MWV15DKL') and status not in ('completed', 'withdrawn');

-- Reports submitted after the export take the rank a new report would get now.
do $$
declare item record;
begin
  for item in select world_id from public.explore_replay_queue
      where admitted_at is null and queue_rank is null order by submitted_at, world_id loop
    update public.explore_replay_queue set queue_rank = public.explore_rank_for_new_report(), priority_report = true
      where world_id = item.world_id;
  end loop;
end $$;

select count(*) filter (where queue_rank is not null) as ranked,
  count(*) filter (where curated_highlight) as highlights,
  count(*) filter (where queue_rank is null) as unranked
from public.explore_replay_queue where admitted_at is null;

commit;
