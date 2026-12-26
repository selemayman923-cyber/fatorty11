-- r117 preflight: قراءة بس، مابيغيّرش أي حاجة. شغّله قبل sns-r117-cairo-date.sql.
-- كل السطور لازم تبقى ok = true (ما عدا السطور المعلّمة «معلومة»).
select 'sns_apply_party_balances exists with the expected signature (org-party-balances.sql installed)' as check_name,
  pg_catalog.to_regprocedure('public.sns_apply_party_balances(uuid,text,date,text,text,text,jsonb)') is not null as ok
union all
select 'its date check is one of the two known forms (old UTC or r117 Cairo)',
  coalesce((select position('p_date>current_date' in pg_catalog.pg_get_functiondef(p.oid))>0
      or position('p_date>(statement_timestamp() at time zone ''Africa/Cairo'')::date' in pg_catalog.pg_get_functiondef(p.oid))>0
    from pg_catalog.pg_proc p where p.oid=pg_catalog.to_regprocedure('public.sns_apply_party_balances(uuid,text,date,text,text,text,jsonb)')),false)
union all
select 'no other overload with the same name',
  (select count(*)=1 from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname='sns_apply_party_balances')
union all
select 'معلومة: r117 already installed',
  coalesce((select position('Africa/Cairo' in pg_catalog.pg_get_functiondef(p.oid))>0 from pg_catalog.pg_proc p
    where p.oid=pg_catalog.to_regprocedure('public.sns_apply_party_balances(uuid,text,date,text,text,text,jsonb)')),false);
