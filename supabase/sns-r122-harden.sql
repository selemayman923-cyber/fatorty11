-- SNS r122 — تقوية الأمان. بيغيّر «مين مسموحله يعمل إيه» بس، ومابيلمسش ولا صف بيانات في أي محل.
--   1) مسح محل كامل من برّه البرنامج (DELETE/TRUNCATE على orgs) مابقاش مسموح لأي حساب أو زائر؛ المسح للأدمن من لوحة Supabase بس.
--   2) جدول النسخ القديمة v2_backups: الكتابة اتقفلت، والنسخ اللي فيه بتفضل زي ما هي (مفيش مسح).
--   3) دوال الأدمن الأربعة مابقتش تتشغّل من غير تسجيل دخول (وجوّاها لسه بتتأكد إنه الأدمن).
-- الصلاحيات القديمة بتتحفظ في sns_r122_grant_backup عشان الرجوع.
-- حارس: في آخر العملية بنتأكد إن العملية دي ماضافتش ولا عدّلت ولا مسحت ولا صف في أي جدول بيانات؛ لو حصل، كله بيتلغي.
-- تشغيله مرتين آمن.
set lock_timeout = '5s';

create table if not exists public.sns_r122_grant_backup (
  object text not null, role text not null, privilege text not null,
  saved_at timestamptz not null default now(),
  primary key (object, role, privilege)
);
alter table public.sns_r122_grant_backup enable row level security;
revoke all on public.sns_r122_grant_backup from public, anon, authenticated, service_role;

do $harden$
declare fn record; touched text; baseline jsonb;
begin
  -- نقطة البداية للحارس: عدد الصفوف اللي العملية الحالية لمستها في كل جدول قبل ما نبدأ
  select coalesce(jsonb_object_agg(relid::text, n_tup_ins + n_tup_upd + n_tup_del), '{}') into baseline from pg_stat_xact_user_tables;
  insert into public.sns_r122_grant_backup(object, role, privilege)
  select 'table:public.orgs', grantee, privilege_type from information_schema.role_table_grants
  where table_schema = 'public' and table_name = 'orgs' and grantee in ('anon','authenticated','PUBLIC') and privilege_type in ('DELETE','TRUNCATE')
  on conflict do nothing;
  insert into public.sns_r122_grant_backup(object, role, privilege)
  select 'table:public.v2_backups', grantee, privilege_type from information_schema.role_table_grants
  where table_schema = 'public' and table_name = 'v2_backups' and grantee in ('anon','authenticated','PUBLIC') and privilege_type in ('INSERT','UPDATE','DELETE','TRUNCATE')
  on conflict do nothing;

  revoke delete, truncate on public.orgs from public, anon, authenticated;
  revoke insert, update, delete, truncate on public.v2_backups from public, anon, authenticated;

  for fn in select p.oid, p.oid::regprocedure::text as sig,
                   coalesce(p.proacl, acldefault('f', p.proowner))::text ~ '(^|[{,])=X' as public_x,
                   coalesce(p.proacl, acldefault('f', p.proowner))::text ~ '(^|[{,])anon=X' as anon_x
            from pg_proc p
            where p.pronamespace = 'public'::regnamespace and p.proname in ('admin_list_orgs','admin_list_affiliates','delete_affiliate','upsert_affiliate')
  loop
    if fn.public_x then insert into public.sns_r122_grant_backup values ('function:public.' || fn.sig, 'PUBLIC', 'EXECUTE', now()) on conflict do nothing; end if;
    if fn.anon_x then insert into public.sns_r122_grant_backup values ('function:public.' || fn.sig, 'anon', 'EXECUTE', now()) on conflict do nothing; end if;
    execute format('revoke execute on function public.%s from public, anon', fn.sig);
    execute format('grant execute on function public.%s to authenticated, service_role', fn.sig);
  end loop;

  -- الحارس: ولا صف اتغيّر في أي جدول غير جدول حفظ الصلاحيات
  select string_agg(schemaname || '.' || relname, ', ') into touched
  from pg_stat_xact_user_tables
  where relname <> 'sns_r122_grant_backup' and (n_tup_ins + n_tup_upd + n_tup_del) > coalesce((baseline ->> relid::text)::bigint, 0);
  if touched is not null then
    raise exception 'SNS_R122_DATA_TOUCHED: % — اتلغى كل حاجة', touched;
  end if;
end
$harden$;

select 'مسح محل من برّه البرنامج' as "البند",
       case when has_table_privilege('authenticated','public.orgs','DELETE') or has_table_privilege('anon','public.orgs','DELETE') then 'لسه مفتوح' else 'اتقفل' end as "النتيجة"
union all
select 'الكتابة في النسخ القديمة',
       case when has_table_privilege('authenticated','public.v2_backups','INSERT') or has_table_privilege('anon','public.v2_backups','INSERT') then 'لسه مفتوح' else 'اتقفل (والنسخ زي ما هي: ' || (select count(*) from public.v2_backups) || ')' end
union all
select 'دوال الأدمن للزوار',
       case when exists (select 1 from pg_proc p where p.pronamespace='public'::regnamespace and p.proname in ('admin_list_orgs','admin_list_affiliates','delete_affiliate','upsert_affiliate') and has_function_privilege('anon',p.oid,'EXECUTE')) then 'لسه مفتوح' else 'اتقفلت' end
union all
select 'سجلات محل الأقمشة', count(*)::text from public.v2_records where org_id = 'b1d7362e-d030-4ace-96b3-6985b2af8d18';
