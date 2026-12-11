-- CONDITIONAL rollback only. Never restore old data over newer production transactions.
-- Refuses after any r75 waste/reversal has been saved. In that case use a forward fix.
begin;
lock table public.v2_records in access exclusive mode;
do $$ begin
 if exists(select from public.v2_records where kind='waste' and data->>'postingVersion'='75') then
  raise exception 'SNS_R75_ROLLBACK_BLOCKED_NEW_DOCUMENTS: keep r75 and use a forward fix';
 end if;
end; $$;
drop trigger if exists sns_r75_waste_guard on public.v2_records;
drop trigger if exists sns_r75_waste_insert_guard on public.v2_records;
drop trigger if exists sns_r75_waste_delete_guard on public.v2_records;
drop trigger if exists sns_r75_site_guard on public.v2_records;
drop trigger if exists sns_r75_stock_boundary on public.v2_records;
drop trigger if exists sns_r75_before_product on public.v2_records;
drop trigger if exists sns_r75_fresh_record on public.v2_records;
drop function if exists public.sns_r75_waste_guard();
drop function if exists public.sns_r75_site_guard();
drop function if exists public.sns_r75_stock_boundary();
drop function if exists public.sns_r75_stock_context();
drop function if exists public.sns_stock_events_ready();
-- Public checked sync, internal r28 and r72 compatibility are deliberately untouched.
commit;
