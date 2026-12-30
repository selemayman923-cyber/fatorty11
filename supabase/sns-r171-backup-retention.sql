-- r171: تنظيف النسخ الاحتياطية اليومية (تثبيت؛ يتشغّل أكتر من مرة عادي)
-- بيحتفظ بآخر 30 يوم كاملة + أول نسخة من كل شهر قبل كده لكل محل. مابيلمسش دالة النسخ ولا أي بيانات حية.
-- الرجوع: sns-r171-backup-retention-rollback.sql
begin;
create or replace function public.sns_prune_org_backups(p_keep_days integer default 30, p_dry boolean default false)
returns integer language plpgsql security definer set search_path to '' as $$
declare removed integer := 0;
begin
  if p_keep_days is null or p_keep_days < 7 then
    raise exception 'SNS_PRUNE_KEEP_TOO_SHORT: keep at least 7 days' using errcode = 'P0001';
  end if;
  if p_dry then
    select count(*) into removed from public.sns_org_backups b
    where b.day < (statement_timestamp() at time zone 'UTC')::date - p_keep_days
      and b.day <> (select min(x.day) from public.sns_org_backups x
                    where x.org_id = b.org_id and date_trunc('month', x.day) = date_trunc('month', b.day));
    return removed;
  end if;
  delete from public.sns_org_backups b
  where b.day < (statement_timestamp() at time zone 'UTC')::date - p_keep_days
    and b.day <> (select min(x.day) from public.sns_org_backups x
                  where x.org_id = b.org_id and date_trunc('month', x.day) = date_trunc('month', b.day));
  get diagnostics removed = row_count;
  return removed;
end; $$;
revoke all on function public.sns_prune_org_backups(integer, boolean) from public;
revoke all on function public.sns_prune_org_backups(integer, boolean) from anon, authenticated;
-- بعد النسخة اليومية (02:00) بنص ساعة
select cron.schedule('sns-prune-backups', '30 2 * * *', 'select public.sns_prune_org_backups()');
commit;
-- للتأكد: select public.sns_prune_org_backups(30, true);  -- عدد اللي هيتشال من غير ما يشيل
