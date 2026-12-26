-- SNS r122 — فحص قبل تقوية الأمان. قراءة بس: مابيغيّرش أي حاجة.
-- بيوريك الصلاحيات اللي هتتقفل، وعدد بيانات محل الأقمشة (عشان تقارنها بعد التركيب وتتأكد إنها زي ما هي).
with fabric as (select 'b1d7362e-d030-4ace-96b3-6985b2af8d18'::uuid as org)
select 1 as "#", 'هيتقفل' as "النوع", 'مسح محل كامل (DELETE/TRUNCATE على orgs) لـ ' || grantee as "البند",
       string_agg(privilege_type, ',' order by privilege_type) as "التفاصيل"
from information_schema.role_table_grants
where table_schema = 'public' and table_name = 'orgs' and grantee in ('anon','authenticated','PUBLIC') and privilege_type in ('DELETE','TRUNCATE')
group by grantee
union all
select 2, 'هيتقفل', 'الكتابة في النسخ القديمة (v2_backups) لـ ' || grantee, string_agg(privilege_type, ',' order by privilege_type)
from information_schema.role_table_grants
where table_schema = 'public' and table_name = 'v2_backups' and grantee in ('anon','authenticated','PUBLIC') and privilege_type in ('INSERT','UPDATE','DELETE','TRUNCATE')
group by grantee
union all
select 3, 'هيتقفل', 'دالة أدمن متاحة للزوار: ' || p.proname, 'هتفضل للمسجلين بس (وجوّاها بتتأكد إنه الأدمن)'
from pg_proc p
where p.pronamespace = 'public'::regnamespace and p.proname in ('admin_list_orgs','admin_list_affiliates','delete_affiliate','upsert_affiliate')
  and has_function_privilege('anon', p.oid, 'EXECUTE')
union all
select 4, 'محل الأقمشة (مش هيتلمس)', kind, count(*)::text || ' سجل'
from public.v2_records, fabric where org_id = fabric.org group by kind
union all
select 5, 'محل الأقمشة (مش هيتلمس)', 'النسخ القديمة v2_backups (هتفضل زي ما هي)', count(*)::text || ' نسخة'
from public.v2_backups
order by 1, 3;
