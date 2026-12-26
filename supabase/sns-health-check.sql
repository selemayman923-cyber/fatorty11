-- SNS r119 — «كشف حالة الخادم». قراءة بس: مابيغيّرش أي حاجة، وينفع يتشغّل في أي وقت.
-- لو جالك إيميل تحذير من Supabase أو المحل اشتكى إن البرنامج تقيل: شغّل الملف ده في SQL Editor وابعت النتيجة.
-- كل سطر فيه: الفحص، والحالة (تمام / انتبه / معلومة)، والتفاصيل. المحلات متسمية بإيميل صاحبها.
with
cairo as (select (now() at time zone 'Africa/Cairo') as now_local, (now() at time zone 'Africa/Cairo')::date as today),
busy as (
  select count(*) filter (where state <> 'idle') as active,
         count(*) filter (where state <> 'idle' and wait_event_type = 'Lock') as waiting,
         coalesce(max(extract(epoch from now() - query_start)) filter (where state <> 'idle'), 0)::int as oldest_s
  from pg_stat_activity
  where usename = 'authenticator' and pid <> pg_backend_pid()
),
conns as (select count(*) as used, current_setting('max_connections')::int as max_conn from pg_stat_activity),
retry_fns as (
  select string_agg(p.proname, ', ' order by p.proname) as names, count(*) as n
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.prosrc ~* 'errcode\s*=\s*''40001'''
),
shops as (
  select o.id, coalesce(u.email, nullif(o.name, ''), o.id::text) as name
  from public.orgs o left join auth.users u on u.id = o.owner_id
),
syncs as (
  select s.id, s.name,
         (select max(b.created_at) from public.sns_sync_batches b where b.org_id = s.id) as last_sync,
         (select count(*) from public.sns_sync_batches b where b.org_id = s.id and b.created_at > now() - interval '1 hour') as last_hour
  from shops s
),
backups as (
  select s.id, s.name, (select max(day) from public.sns_org_backups k where k.org_id = s.id) as last_day,
         (select count(*) from public.sns_org_backups k where k.org_id = s.id) as copies
  from shops s
),
job as (
  select j.jobid, j.jobname, j.schedule, j.active from cron.job j where j.jobname = 'sns-daily-backup'
),
last_run as (
  select d.status, d.return_message, d.start_time
  from cron.job_run_details d join job on job.jobid = d.jobid
  order by d.start_time desc limit 1
),
other_jobs as (select string_agg(jobname || ' (' || schedule || ')', ', ') as names, count(*) as n from cron.job where jobname <> 'sns-daily-backup'),
old_paths as (
  select
    coalesce(bool_or(has_function_privilege('anon', p.oid, 'EXECUTE') or has_function_privilege('authenticated', p.oid, 'EXECUTE')), false) as fn_open,
    bool_or(has_table_privilege('anon', 'public.v2_records', 'INSERT') or has_table_privilege('authenticated', 'public.v2_records', 'INSERT')
            or has_table_privilege('authenticated', 'public.v2_records', 'UPDATE') or has_table_privilege('authenticated', 'public.v2_records', 'DELETE')) as table_open
  from (select 1) one left join pg_proc p on p.proname = 'v2_apply_changes' and p.pronamespace = 'public'::regnamespace
),
open_tables as (
  select string_agg(c.relname, ', ' order by c.relname) as names, count(*) as n
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity
    and (has_table_privilege('anon', c.oid, 'SELECT') or has_table_privilege('authenticated', c.oid, 'SELECT'))
),
subs as (
  select s.name, x.status, x.expires_at from shops s left join public.subscriptions x on x.org_id = s.id
),
size as (select pg_database_size(current_database()) as bytes)
select 1 as "#", 'طلبات شغالة على الخادم دلوقتي' as "الفحص",
       case when busy.active > 8 or busy.waiting > 2 or busy.oldest_s > 30 then 'انتبه' else 'تمام' end as "الحالة",
       busy.active || ' شغالة، ' || busy.waiting || ' مستنية قفل، أقدم واحد بقاله ' || busy.oldest_s || ' ثانية' as "التفاصيل"
from busy
union all
select 2, 'أخطاء بتخلّي الخادم يعيد الطلب لوحده',
       case when retry_fns.n > 0 then 'انتبه' else 'تمام' end,
       case when retry_fns.n > 0 then 'دوال لسه فيها 40001: ' || retry_fns.names || ' — شغّل sns-r119-stop-retry.sql' else 'مفيش' end
from retry_fns
union all
select 3, 'الاتصالات بقاعدة البيانات',
       case when conns.used > conns.max_conn * 0.8 then 'انتبه' else 'تمام' end,
       conns.used || ' من ' || conns.max_conn
from conns
union all
select 10 + row_number() over (order by s.name), 'آخر مزامنة ناجحة: ' || s.name, 'معلومة',
       coalesce(to_char(s.last_sync at time zone 'Africa/Cairo', 'YYYY-MM-DD HH24:MI'), 'لسه مفيش') || ' — في آخر ساعة: ' || s.last_hour
from syncs s
union all
select 30 + row_number() over (order by b.name), 'آخر نسخة احتياطية: ' || b.name,
       case when b.last_day is null or b.last_day < (select today from cairo) - 1 then 'انتبه' else 'تمام' end,
       coalesce(b.last_day::text, 'مفيش') || ' — عدد النسخ المحفوظة ' || b.copies
from backups b
union all
select 50, 'مهمة النسخ اليومي (4 الفجر)',
       case when not exists (select 1 from job) then 'انتبه'
            when not (select active from job) then 'انتبه'
            when (select status from last_run) is not null and (select status from last_run) <> 'succeeded' then 'انتبه'
            else 'تمام' end,
       case when not exists (select 1 from job) then 'المهمة مش موجودة — شغّل sns-r119-backup.sql'
            else 'آخر تشغيل: ' || coalesce(to_char((select start_time from last_run) at time zone 'Africa/Cairo', 'YYYY-MM-DD HH24:MI') || ' ' ||
                 (select status from last_run) || coalesce(' ' || left((select return_message from last_run), 120), ''), 'لسه ماشتغلتش') end
union all
select 51, 'مهام مجدولة تانية', case when other_jobs.n > 0 then 'انتبه' else 'تمام' end,
       coalesce(other_jobs.names, 'مفيش')
from other_jobs
union all
select 60, 'الطرق القديمة للكتابة مقفولة',
       case when old_paths.fn_open or old_paths.table_open then 'انتبه' else 'تمام' end,
       case when old_paths.fn_open or old_paths.table_open then 'فيه طريق قديم مفتوح — شغّل sns-r119-close-old-paths.sql' else 'مقفولة' end
from old_paths
union all
select 61, 'جداول مكشوفة من غير حماية صفوف',
       case when open_tables.n > 0 then 'انتبه' else 'تمام' end,
       coalesce(open_tables.names, 'مفيش')
from open_tables
union all
select 70 + row_number() over (order by s.name), 'الاشتراك: ' || s.name,
       case when s.expires_at is null or s.expires_at < now() + interval '5 days' then 'انتبه' else 'تمام' end,
       coalesce(s.status, '-') || ' — ينتهي ' || coalesce(to_char(s.expires_at at time zone 'Africa/Cairo', 'YYYY-MM-DD'), '-')
from subs s
union all
select 90, 'حجم قاعدة البيانات',
       case when size.bytes > 400 * 1024 * 1024 then 'انتبه' else 'تمام' end,
       pg_size_pretty(size.bytes) || ' من 500 MB في الخطة المجانية'
from size
union all
select 91, 'عدد المحلات والحسابات', 'معلومة',
       (select count(*) from public.orgs) || ' محل، ' || (select count(*) from auth.users) || ' حساب'
order by 1;
