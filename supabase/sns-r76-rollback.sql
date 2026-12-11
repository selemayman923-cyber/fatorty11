-- Only before any r76 supplier finance transactions. After use, fix forward.
begin;
lock table public.v2_records in access exclusive mode;
do $$ declare original text;begin
 if exists(select from public.v2_records where kind='cash' and data ? 'supplierFinance') then raise exception 'SNS_R76_ROLLBACK_BLOCKED_NEW_DOCUMENTS';end if;
 if to_regclass('public.sns_r76_migration_state') is not null then select settlement_definition into original from public.sns_r76_migration_state where id=true;if original is not null then execute original;end if;end if;
end;$$;
drop trigger if exists sns_r76_supplier_finance_guard on public.v2_records;
drop trigger if exists sns_r76_finance_before on public.v2_records;
drop trigger if exists sns_r76_finance_fresh on public.v2_records;
drop function if exists public.sns_r76_supplier_finance_guard();
drop function if exists public.sns_r76_finance_context();
drop function if exists public.sns_supplier_finance_ready();
drop table if exists public.sns_r76_migration_state;
commit;
