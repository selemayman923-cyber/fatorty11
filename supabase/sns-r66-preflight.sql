-- Read-only. The r62 schema is the prerequisite for this release.
select
  to_regprocedure('public.sns_apply_changes_checked(uuid,jsonb,jsonb,jsonb,jsonb,uuid)') is not null as checked_sync,
  exists(select from pg_trigger where tgrelid=to_regclass('public.v2_records') and tgname='sns_r62_record_guard'
    and tgenabled in ('O','A')) as r62_receipt_guard,
  exists(select from pg_trigger where tgrelid=to_regclass('public.v2_records') and tgname='sns_r66_invoice_permissions'
    and tgenabled in ('O','A')) as invoice_roles_guard;
