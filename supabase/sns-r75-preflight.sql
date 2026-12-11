-- READ ONLY. Run before and after r75; false r75 fields are expected before installation.
select
 to_regprocedure('public.sns_apply_changes_checked(uuid,jsonb,jsonb,jsonb,jsonb,uuid)') is not null as checked_sync,
 exists(select from pg_trigger where tgrelid=to_regclass('public.v2_records') and tgname='sns_guard_locked_accounting_record' and tgenabled in ('O','A')) as period_guard,
 exists(select from pg_trigger where tgrelid=to_regclass('public.v2_records') and tgname='sns_stock_holds_guard' and tgenabled in ('O','A')) as reservation_guard,
 to_regprocedure('public.sns_stock_events_ready()') is not null as r75_ready,
 exists(select from pg_trigger where tgrelid=to_regclass('public.v2_records') and tgname='sns_r75_stock_boundary' and tgenabled in ('O','A')) as stock_boundary,
 exists(select from pg_trigger where tgrelid=to_regclass('public.v2_records') and tgname='sns_r75_site_guard' and tgdeferrable and tginitdeferred and tgenabled in ('O','A')) as warehouse_guard,
 (select count(*)=3 from pg_trigger where tgrelid=to_regclass('public.v2_records') and tgname in ('sns_r75_waste_guard','sns_r75_waste_insert_guard','sns_r75_waste_delete_guard') and tgdeferrable and tginitdeferred and tgenabled in ('O','A')) as waste_guards,
 coalesce(has_function_privilege('anon',to_regprocedure('public.sns_stock_events_ready()'),'EXECUTE'),false) as anonymous_ready,
 coalesce(has_function_privilege('authenticated',to_regprocedure('public.sns_stock_events_ready()'),'EXECUTE'),false) as authenticated_ready,
 coalesce(has_function_privilege('authenticated',to_regprocedure('public.sns_apply_changes_checked_base_r28(uuid,jsonb,jsonb,jsonb,jsonb,uuid)'),'EXECUTE'),false) as internal_base_exposed;
-- Existence and grants are installation evidence only. Execution and role tests remain necessary.
