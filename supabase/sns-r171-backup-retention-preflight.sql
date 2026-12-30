-- r171 preflight (قراءة بس، مابيغيّرش حاجة): جاهزية تنظيف النسخ الاحتياطية اليومية
-- السياسة: آخر 30 يوم كاملة + أول نسخة من كل شهر قبل كده، لكل محل. البيانات الحية (v2_records/v2_settings) مابتتلمسش.
select 'table sns_org_backups exists' as check_name, to_regclass('public.sns_org_backups') is not null as ok, null::text as detail
union all select 'pg_cron is installed', exists(select 1 from pg_extension where extname='pg_cron'), null
union all select 'daily backup job is scheduled', exists(select 1 from cron.job where jobname='sns-daily-backup' and active), null
union all select 'معلومة: backups now', true, (select count(*)::text from public.sns_org_backups)
union all select 'معلومة: backups that would be removed', true, (
  select count(*)::text from public.sns_org_backups b
  where b.day < current_date - 30
    and b.day <> (select min(x.day) from public.sns_org_backups x where x.org_id=b.org_id and date_trunc('month',x.day)=date_trunc('month',b.day)))
union all select 'معلومة: prune job already installed', exists(select 1 from cron.job where jobname='sns-prune-backups'), null;
