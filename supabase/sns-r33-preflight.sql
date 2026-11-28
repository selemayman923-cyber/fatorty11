begin read only;
with checks as (
  select to_regprocedure('public.sns_warehouse_request(uuid,uuid,text,text,text,text,numeric,text)') as requests_rpc,
    to_regprocedure('public.sns_apply_changes_checked(uuid,jsonb,jsonb,jsonb,jsonb,uuid)') as checked_sync,
    to_regclass('public.sns_warehouse_requests') as requests_table
)
select checked_sync is not null as checked_sync_installed,
  requests_table is not null as requests_table_installed,
  requests_rpc is not null as requests_rpc_installed,
  (select relrowsecurity from pg_class where oid=requests_table) as requests_rls_on,
  has_function_privilege('anon',requests_rpc::oid,'EXECUTE') as anon_can_execute,
  has_function_privilege('authenticated',requests_rpc::oid,'EXECUTE') as authenticated_can_execute,
  has_table_privilege('authenticated',requests_table::oid,'UPDATE') as authenticated_can_update_directly
from checks;
commit;
