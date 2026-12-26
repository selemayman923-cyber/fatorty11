-- r119 النسخ الاحتياطي — رجوع: بيشيل المهمة الجديدة ويرجّع المهمة القديمة زي ما كانت بالظبط. بيتكرر من غير ضرر.
-- النسخ اللي اتاخدت بتفضل محفوظة (مابنمسحش نسخ احتياطية).
begin;
do $$
declare j record;
begin
  perform cron.unschedule(jobid) from cron.job where jobname = 'sns-daily-backup';
  if to_regclass('public.sns_r119_cron_backup') is null then
    raise notice 'r119 backup rollback: nothing saved — nothing to restore';
    return;
  end if;
  for j in execute 'select jobname, schedule, command from public.sns_r119_cron_backup' loop
    if not exists (select 1 from cron.job where jobname = j.jobname) then
      perform cron.schedule(j.jobname, j.schedule, j.command);
    end if;
  end loop;
end $$;
commit;
