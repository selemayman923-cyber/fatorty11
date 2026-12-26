-- r109 preflight: قراءة بس، مابيغيّرش أي حاجة. شغّله قبل sns-r109-admin-subscription-days.sql.
-- كل السطور لازم تبقى ok = true (ما عدا السطور المعلّمة «معلومة»).
select 'subscriptions table' as check_name, pg_catalog.to_regclass('public.subscriptions') is not null as ok
union all
select 'sns_billing_reviewers table (sns-manual-billing.sql installed)', pg_catalog.to_regclass('public.sns_billing_reviewers') is not null
union all
select 'sns_billing_history table', pg_catalog.to_regclass('public.sns_billing_history') is not null
union all
select 'one subscription row per shop', not exists(select 1 from public.subscriptions group by org_id having count(*) > 1)
union all
select 'at least one billing reviewer (the platform admin)', exists(select 1 from public.sns_billing_reviewers)
union all
select 'no other function with the same name and a different signature',
  not exists(select 1 from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('sns_admin_subscription_days','sns_admin_subscription_log')
      and p.oid::regprocedure::text not in (
        'sns_admin_subscription_days(uuid,text,integer,text,timestamp with time zone,text,timestamp with time zone)',
        'sns_admin_subscription_log(uuid,integer)'))
union all
select 'معلومة: r109 already installed', pg_catalog.to_regclass('public.sns_subscription_adjustments') is not null;
