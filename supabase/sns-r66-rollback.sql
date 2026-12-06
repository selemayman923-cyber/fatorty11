begin;
drop trigger if exists sns_r66_invoice_permissions on public.v2_records;
drop function if exists public.sns_r66_invoice_permissions();
commit;
