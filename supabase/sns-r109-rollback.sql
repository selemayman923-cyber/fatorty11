-- r109 rollback: بيشيل دوال تعديل المدة وسجلها. التواريخ اللي اتعدّلت في subscriptions بتفضل زي ما هي.
-- جدول السجل بيتشال بس لو فاضي، عشان مانمسحش تاريخ تعديلات حقيقي. لو عايز تمسحه وفيه بيانات، امسحه بإيدك بعد ما تاخد نسخة.
begin;
drop function if exists public.sns_admin_subscription_days(uuid,text,integer,text,timestamptz,text,timestamptz);
drop function if exists public.sns_admin_subscription_log(uuid,integer);
do $$
begin
  if pg_catalog.to_regclass('public.sns_subscription_adjustments') is not null
    and not exists (select 1 from public.sns_subscription_adjustments) then
    drop table public.sns_subscription_adjustments;
  end if;
end;
$$;
commit;
