-- r119 النسخ الاحتياطي اليومي — فحص قبل التركيب: قراءة بس. كل السطور لازم ok = true (ما عدا «معلومة»).
select 'pg_cron installed (cron.job)' as check_name, to_regclass('cron.job') is not null as ok
union all
select 'backup function sns_create_org_backup exists and is security definer',
  coalesce((select p.prosecdef from pg_proc p join pg_namespace n on n.oid=p.pronamespace
            where n.nspname='public' and p.proname='sns_create_org_backup'
              and pg_get_function_identity_arguments(p.oid)='p_org uuid'),false)
union all
select 'backup table sns_org_backups exists', to_regclass('public.sns_org_backups') is not null
union all
select 'auth.role() reads the role from the request claims (the new job relies on it)',
  coalesce((select pg_get_functiondef(p.oid) ~ 'request\.jwt\.claim' from pg_proc p join pg_namespace n on n.oid=p.pronamespace
            where n.nspname='auth' and p.proname='role' and p.pronargs=0),false)
union all
select 'معلومة: old internet backup job (fatorty-daily-backup) is still scheduled',
  exists (select 1 from cron.job where jobname='fatorty-daily-backup')
union all
select 'معلومة: r119 backup already installed', to_regprocedure('public.sns_backup_all_shops()') is not null;
