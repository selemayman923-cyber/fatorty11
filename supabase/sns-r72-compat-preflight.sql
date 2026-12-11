-- Read only. Before install r72 flags may be false; anon flags must be false.
with entry as (
 select pg_get_functiondef(to_regprocedure('public.sns_apply_changes_checked(uuid,jsonb,jsonb,jsonb,jsonb,uuid)')) as body
), target as (
 select case when body ~ 'actor_role = ''accountant'' and record_kind = any\(array\[' then
   to_regprocedure('public.sns_apply_changes_checked(uuid,jsonb,jsonb,jsonb,jsonb,uuid)')
 when position('public.sns_apply_changes_checked_base_r28(p_org,p_upserts,p_deletes,p_settings,p_settings_base,p_batch)' in body)>0 then
   to_regprocedure('public.sns_apply_changes_checked_base_r28(uuid,jsonb,jsonb,jsonb,jsonb,uuid)') end as procedure,
 body from entry
)
select to_regclass('public.org_members') is not null as memberships,
 to_regclass('public.v2_records') is not null as records,
 to_regclass('public.sns_sync_batches') is not null as sync_batches,
 procedure::text as permission_target,
 coalesce(pg_get_functiondef(procedure) ~ 'actor_role = ''accountant'' and record_kind = any\(array\[',false) as supported_permission_contract,
 to_regprocedure('public.sns_can_post_staff_finance(uuid)') is not null as r72_installed,
 exists(select from pg_trigger where tgname='sns_r72_staff_insert_context' and not tgisinternal) as fresh_record_guard,
 exists(select from pg_trigger where tgname='sns_r72_staff_finance_guard' and not tgisinternal and tgdeferrable and tginitdeferred) as deferred_guard,
 coalesce(has_function_privilege('anon',to_regprocedure('public.sns_can_post_staff_finance(uuid)'),'EXECUTE'),false) as anonymous_execute,
 coalesce(has_function_privilege('authenticated',to_regprocedure('public.sns_can_post_staff_finance(uuid)'),'EXECUTE'),false) as authenticated_execute,
 case when position('public.sns_apply_changes_checked_base_r28(' in body)>0 then
   coalesce(has_function_privilege('authenticated',procedure,'EXECUTE'),false)
 else false end as authenticated_can_call_internal_base,
 case when position('public.sns_apply_changes_checked_base_r28(' in body)>0 then
   coalesce(has_function_privilege('anon',procedure,'EXECUTE'),false)
 else false end as anonymous_can_call_internal_base
from target;
