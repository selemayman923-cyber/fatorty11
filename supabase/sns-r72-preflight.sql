-- Read-only checks. These do not execute or prove business workflows.
with dependencies as (
 select to_regclass('public.org_members') is not null as memberships,
        to_regclass('public.orgs') is not null as organizations,
        to_regclass('public.v2_records') is not null as records,
        to_regclass('public.v2_settings') is not null as settings,
        to_regprocedure('public.sns_apply_changes_checked(uuid,jsonb,jsonb,jsonb,jsonb,uuid)') as sync
)
select memberships,organizations,records,settings,sync is not null as checked_sync,
 coalesce(pg_get_functiondef(sync) ~ 'actor_role = ''accountant'' and record_kind = any\(array\[',false) as supported_permission_contract
from dependencies;
select exists(select from pg_trigger where tgname='sns_r72_staff_insert_context' and not tgisinternal) as fresh_record_guard,
 to_regprocedure('public.sns_can_post_staff_finance(uuid)') is not null as r72_installed,
 exists(select from pg_trigger where tgname='sns_r72_staff_finance_guard' and not tgisinternal and tgdeferrable and tginitdeferred) as deferred_guard,
 coalesce(has_function_privilege('anon',to_regprocedure('public.sns_can_post_staff_finance(uuid)'),'EXECUTE'),false) as anonymous_execute,
 coalesce(has_function_privilege('authenticated',to_regprocedure('public.sns_can_post_staff_finance(uuid)'),'EXECUTE'),false) as authenticated_execute;
