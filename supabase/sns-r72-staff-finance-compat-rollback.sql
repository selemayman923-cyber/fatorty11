-- Review-only rollback option; do not execute during normal installation.
-- Removes staff-finance access/guards, preserves every business record.
begin;
do $$
declare prior text; installed text; signature text; stored_outer text; target regprocedure; current_definition text;
begin
 select definition into signature from public.sns_r72_migration_state where name='compat_target_signature';
 select definition into prior from public.sns_r72_migration_state where name='compat_before';
 select definition into installed from public.sns_r72_migration_state where name='compat_after';
 select definition into stored_outer from public.sns_r72_migration_state where name='compat_outer';
 if signature is null or signature not in (
   'public.sns_apply_changes_checked(uuid,jsonb,jsonb,jsonb,jsonb,uuid)',
   'public.sns_apply_changes_checked_base_r28(uuid,jsonb,jsonb,jsonb,jsonb,uuid)') then
   raise exception 'SNS_R72_ROLLBACK_REVIEW_REQUIRED'; end if;
 target:=to_regprocedure(signature);
 if target is null then raise exception 'SNS_R72_ROLLBACK_REVIEW_REQUIRED'; end if;
 current_definition:=pg_get_functiondef(target);
 if prior is null or installed is null or (current_definition is distinct from installed and current_definition is distinct from prior)
   or (signature like '%_base_r28(%' and pg_get_functiondef(
     'public.sns_apply_changes_checked(uuid,jsonb,jsonb,jsonb,jsonb,uuid)'::regprocedure) is distinct from stored_outer) then
   raise exception 'SNS_R72_ROLLBACK_REVIEW_REQUIRED'; end if;
 if current_definition is distinct from prior then execute prior; end if;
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
