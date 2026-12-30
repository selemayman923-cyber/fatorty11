-- r171 رجوع: يشيل مهمة التنظيف والدالة. النسخ اللي اتشالت قبل كده مابترجعش (نسخها البرّانية على جيت هب موجودة).
begin;
select cron.unschedule(jobid) from cron.job where jobname = 'sns-prune-backups';
drop function if exists public.sns_prune_org_backups(integer, boolean);
commit;
