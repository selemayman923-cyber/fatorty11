-- Read-only. All prerequisite columns should be true before installation.
select to_regclass('public.org_members') is not null as membership_table,
       to_regclass('public.v2_records') is not null as records_table,
       to_regclass('public.sns_warehouse_requests') is not null as warehouse_requests,
       to_regprocedure('public.sns_apply_changes_checked(uuid,jsonb,jsonb,jsonb,jsonb,uuid)') is not null as checked_sync,
       exists(select 1 from pg_trigger where tgrelid=to_regclass('public.v2_records')
         and tgname='sns_stock_holds_guard' and tgenabled in ('O','A')) as reservation_guard,
       to_regprocedure('public.sns_count_draft(uuid,text,text,uuid,jsonb)') is not null as shared_count_installed,
       to_regprocedure('public.sns_warehouse_transit(uuid,uuid,text,uuid,numeric)') is not null as transit_installed,
       exists(select 1 from pg_trigger where tgrelid=to_regclass('public.v2_records')
         and tgname='sns_r62_record_guard' and tgenabled in ('O','A')) as safeguards_installed;
