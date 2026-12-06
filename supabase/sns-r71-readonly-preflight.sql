-- Read-only inventory of installed contracts. Presence is not a functional acceptance test.
-- This query changes no records, grants, policies or subscriptions.
with required(name) as (values
 ('sns_apply_changes_checked'),('sns_ensure_owner_shop'),('sns_create_org_backup'),
 ('sns_can_manage_party_balances'),('sns_apply_party_balances'),
 ('sns_warehouse_request'),('sns_warehouse_availability'),('sns_count_draft'),
 ('sns_r66_invoice_permissions'),('sns_review_transfer'))
select name as check_name,
  exists(select from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname=required.name) as installed,
  coalesce((select bool_or(has_function_privilege('anon',p.oid,'EXECUTE')) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname=required.name),false) as anonymous_execute,
  coalesce((select bool_or(has_function_privilege('authenticated',p.oid,'EXECUTE')) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname=required.name),false) as authenticated_execute
from required order by name;
select c.relname as table_name,c.relrowsecurity as rls_enabled,
 has_table_privilege('authenticated',c.oid,'INSERT') as direct_insert,
 has_table_privilege('authenticated',c.oid,'UPDATE') as direct_update,
 has_table_privilege('authenticated',c.oid,'DELETE') as direct_delete
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relname in ('v2_records','v2_settings','org_members','sns_count_drafts','sns_party_balance_editors');
