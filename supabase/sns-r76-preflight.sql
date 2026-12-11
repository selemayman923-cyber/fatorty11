-- Read only; an installation check, not a transaction test.
select to_regprocedure('public.sns_apply_changes_checked(uuid,jsonb,jsonb,jsonb,jsonb,uuid)') is not null as checked_sync,
 to_regprocedure('public.sns_stock_events_ready()') is not null as r75_stock_ready,
 coalesce(position('amount := (doc#>>''{invoiceSettlement,amount}'')::numeric;' in pg_get_functiondef(to_regprocedure('public.sns_check_invoice_settlement()')))>0,false) as supported_settlement_contract,
 coalesce(position('SNS_R76_PURCHASE_PAYMENT_CORRECTION' in pg_get_functiondef(to_regprocedure('public.sns_check_invoice_settlement()')))>0,false) as r76_settlement_installed,
 exists(select from pg_trigger where tgrelid=to_regclass('public.v2_records') and tgname='sns_r76_supplier_finance_guard' and tgenabled in ('O','A') and tgdeferrable and tginitdeferred) as deferred_finance_guard,
 coalesce(has_function_privilege('anon',to_regprocedure('public.sns_supplier_finance_ready()'),'EXECUTE'),false) as anon_ready,
 coalesce(has_function_privilege('authenticated',to_regprocedure('public.sns_supplier_finance_ready()'),'EXECUTE'),false) as authenticated_ready,
 coalesce(has_function_privilege('authenticated',to_regprocedure('public.sns_apply_changes_checked_base_r28(uuid,jsonb,jsonb,jsonb,jsonb,uuid)'),'EXECUTE'),false) as internal_base_exposed;
