-- Pitch traction snapshot: registered users, paying users, Console buyers.
-- READ-ONLY. A single SELECT: it writes nothing and takes no locks beyond normal reads.
-- Run against production only with the owner's approval for this script:
--   supabase db query --linked -f scripts/pitch-traction-snapshot.sql
-- Save the output as docs/pitch/traction/pitch-traction-YYYYMMDD.json.
--
-- Definitions (extends docs/pitch/sxsw-2027/pitch-traction-20261110.json, same base rules):
--   accounts      human accounts, excluding Architects, @putopia.internal and deletion requests.
--   registered    registered_at set, or a confirmed email with a recorded sign-in.
--   confirmed     positive live Stripe payments in voyager_orders + initiation_orders,
--                 deduplicated by payment intent/session; paid/preparing/shipped/delivered;
--                 no known dispute; not fully refunded. Gross is not recognized revenue.
--   console       initiation order_kind 'standard' (Complete, includes the Console) or
--                 'legacy_upgrade' (Console + Pack 4 upgrade), or a legacy voyager_orders
--                 'device_batch_claim'. 'initial' (Packs 1-2) and 'voyager_pack' are not Console.
--   active_30d    last_sign_in_at within 30 days. Persistent sessions without a new sign-in
--                 are not counted, so this understates activity.
--   cohort_active_now  share of each registration-month cohort active in the last 30 days.
--                 This is "still active today", not true day-N retention.
with accounts as (
  select u.id, u.last_sign_in_at,
         coalesce(p.registered_at, u.created_at) as joined_at,
         (p.registered_at is not null or (u.email_confirmed_at is not null and u.last_sign_in_at is not null)) as registered
  from auth.users u join public.voyager_profiles p on p.id = u.id
  where p.account_kind = 'human' and p.role <> 'architect'
    and coalesce(u.email, '') not like '%@putopia.internal'
    and not exists (select 1 from public.account_deletions d where d.user_id = u.id)
),
raw_payments as (
  select 'voyager' as source, coalesce(stripe_payment_intent, stripe_session_id) as payment_key,
         user_id, product_type as offer, amount, currency, status, paid_at
  from public.voyager_orders
  where starts_with(stripe_session_id, 'cs_live_') and paid_at is not null and amount > 0
    and product_type is distinct from 'initiation_console_claim'
  union all
  select 'initiation', coalesce(stripe_payment_intent, stripe_session_id),
         user_id, order_kind, amount, currency, status, paid_at
  from public.initiation_orders
  where stripe_livemode is true and paid_at is not null and amount > 0
),
payments as (
  select distinct on (r.payment_key) r.*,
         coalesce(f.refunded_amount, 0) as known_refund,
         coalesce(f.disputed, false) as known_dispute
  from raw_payments r
  join accounts a on a.id = r.user_id
  left join public.initiation_refund_state f
    on r.source = 'initiation' and f.payment_intent = r.payment_key
  where r.payment_key is not null
  order by r.payment_key, r.source, r.paid_at desc
),
confirmed as (
  select p.*,
         ((p.source = 'initiation' and p.offer in ('standard', 'legacy_upgrade'))
           or (p.source = 'voyager' and p.offer = 'device_batch_claim')) as is_console
  from payments p
  where p.status in ('paid', 'preparing', 'shipped', 'delivered')
    and not p.known_dispute and p.known_refund < p.amount
),
per_user as (
  select a.id, a.registered, a.joined_at,
         (a.last_sign_in_at >= now() - interval '30 days') as active_30d,
         min(c.paid_at) as first_paid_at,
         min(c.paid_at) filter (where c.is_console) as first_console_at,
         min(c.paid_at) filter (where not c.is_console) as first_other_paid_at,
         count(c.payment_key) as payments
  from accounts a
  left join confirmed c on c.user_id = a.id
  group by a.id, a.registered, a.joined_at, a.last_sign_in_at
),
people as (
  select *,
         case when first_console_at is not null then 'console_buyer'
              when first_paid_at is not null then 'paid_no_console'
              else 'free' end as segment
  from per_user
  where registered or first_paid_at is not null
)
select jsonb_build_object(
  'as_of_utc', now(),

  'funnel', jsonb_build_object(
    'registered',             (select count(*) from people where registered),
    'registered_active_30d',  (select count(*) from people where registered and active_30d),
    'paying_users',           (select count(*) from people where first_paid_at is not null),
    'console_buyers',         (select count(*) from people where first_console_at is not null),
    'paying_users_not_registered', (select count(*) from people where first_paid_at is not null and not registered)
  ),

  'confirmed_by_offer', (select jsonb_agg(to_jsonb(b) order by b.source, b.offer) from (
    select source, offer, currency, is_console, count(*) as payments,
           sum(amount) as gross_minor_units, sum(known_refund) as tracked_refunds_minor_units,
           round(avg(amount)) as avg_amount_minor_units
    from confirmed group by source, offer, currency, is_console
  ) b),

  'segments', (select jsonb_agg(to_jsonb(s) order by s.segment) from (
    select segment, count(*) as users,
           count(*) filter (where active_30d) as active_30d,
           round(100.0 * count(*) filter (where active_30d) / nullif(count(*), 0), 1) as active_30d_pct
    from people group by segment
  ) s),

  'monthly', (select jsonb_agg(to_jsonb(m) order by m.month) from (
    select to_char(mo, 'YYYY-MM') as month,
           (select count(*) from people where registered and date_trunc('month', joined_at) = mo) as new_registered,
           (select count(*) from people where date_trunc('month', first_paid_at) = mo) as new_paying_users,
           (select count(*) from people where date_trunc('month', first_console_at) = mo) as new_console_buyers
    from generate_series(
      date_trunc('month', (select min(joined_at) from people)),
      date_trunc('month', now()), interval '1 month') as mo
  ) m),

  'cohort_active_now', (select jsonb_agg(to_jsonb(c) order by c.cohort) from (
    select to_char(date_trunc('month', joined_at), 'YYYY-MM') as cohort,
           count(*) as registered,
           count(*) filter (where active_30d) as active_30d_now,
           count(*) filter (where first_paid_at is not null) as paid,
           count(*) filter (where first_console_at is not null) as console_buyers
    from people where registered group by 1
  ) c),

  'timing_days', jsonb_build_object(
    'median_register_to_first_payment', (select round((percentile_cont(0.5) within group (
        order by extract(epoch from first_paid_at - joined_at) / 86400))::numeric, 1)
      from people where first_paid_at is not null and first_paid_at >= joined_at),
    'median_register_to_console', (select round((percentile_cont(0.5) within group (
        order by extract(epoch from first_console_at - joined_at) / 86400))::numeric, 1)
      from people where first_console_at is not null and first_console_at >= joined_at)
  ),

  'upgrade_and_repeat', jsonb_build_object(
    'console_buyers_who_paid_for_something_else_first',
      (select count(*) from people where first_console_at is not null and first_other_paid_at < first_console_at),
    'paid_no_console_users', (select count(*) from people where segment = 'paid_no_console'),
    'users_with_2plus_payments', (select count(*) from people where payments >= 2)
  ),

  'first_confirmed_payment', (select min(paid_at) from confirmed)
) as snapshot;
