-- Restores the previous sync permission contract; keeps all financial records.
-- Only apply after reviewing active clients and verifying a recoverable backup.
begin;
do $$
declare prior text; installed text; current_definition text;
begin
 select definition into prior from public.sns_r72_migration_state where name='checked_sync_before_r72';
 select definition into installed from public.sns_r72_migration_state where name='checked_sync_after_r72';
 current_definition:=pg_get_functiondef('public.sns_apply_changes_checked(uuid,jsonb,jsonb,jsonb,jsonb,uuid)'::regprocedure);
 if prior is null or installed is null or current_definition is distinct from installed then
   raise exception 'SNS_R72_ROLLBACK_REVIEW_REQUIRED';
 end if;
 execute prior;
end;
$$;
drop trigger if exists sns_r72_staff_insert_context on public.v2_records;
drop function if exists public.sns_r72_staff_insert_context();
drop trigger if exists sns_r72_staff_finance_guard on public.v2_records;
drop trigger if exists sns_r72_staff_finance_insert_guard on public.v2_records;
drop trigger if exists sns_r72_staff_finance_delete_guard on public.v2_records;
drop function if exists public.sns_r72_staff_finance_guard();
drop function if exists public.sns_can_post_staff_finance(uuid);
commit;
