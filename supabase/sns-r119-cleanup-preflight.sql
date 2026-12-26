-- SNS r119 — قبل تنضيف الخادم: قراءة بس، مابيمسحش حاجة.
-- بيوريك كل محل وكل حساب: هيفضل ولا هيتمسح، وليه. وكل جدول فيه كام صف هيتمسح.
-- المحلات متسمية بإيميل صاحبها. محل الأقمشة بيفضل زي ما هو. أي محل تاني اتشغّل في آخر ٣ أيام هيوقف التنفيذ كله
-- (احتياط لو عميل جديد دخل)، ما عدا محل الأدمن التجريبي.
with
keep as (select 'b1d7362e-d030-4ace-96b3-6985b2af8d18'::uuid as org, 'esmaailbadran01@gmail.com'::text as owner_email,
                'selemayman923@gmail.com'::text as admin_email),
targets as (select o.id from public.orgs o, keep where o.id <> keep.org),
keep_users as (
  select o.owner_id as id from public.orgs o, keep where o.id = keep.org
  union select m.user_id from public.org_members m, keep where m.org_id = keep.org
),
reviewers as (
  select (xpath('/row/id/text()', x))[1]::text::uuid as id
  from unnest(case when to_regclass('public.sns_billing_reviewers') is null then array[]::xml[]
                   else xpath('/table/row', query_to_xml('select user_id as id from public.sns_billing_reviewers', false, false, '')) end) x
),
related as (
  select o.owner_id as id, o.id as org from public.orgs o join targets t on t.id = o.id
  union select m.user_id, m.org_id from public.org_members m join targets t on t.id = m.org_id
),
activity as (
  select o.id,
         (select max(r.updated_at) from public.v2_records r where r.org_id = o.id) as last_record,
         (select count(*) from public.v2_records r where r.org_id = o.id) as records,
         (select count(*) from public.org_members m where m.org_id = o.id) as members
  from public.orgs o
),
org_cols as (
  select distinct n.nspname as sch, c.relname as tbl, a.attname as col
  from pg_constraint k
  join pg_class c on c.oid = k.conrelid join pg_namespace n on n.oid = c.relnamespace
  join pg_attribute a on a.attrelid = k.conrelid and a.attnum = k.conkey[1]
  where k.contype = 'f' and k.confrelid = 'public.orgs'::regclass and cardinality(k.conkey) = 1
  union
  select n.nspname, c.relname, a.attname
  from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace
  where a.attname = 'org_id' and not a.attisdropped and c.relkind = 'r'
    and n.nspname not in ('pg_catalog','information_schema','auth','storage','cron','net','extensions','graphql','graphql_public',
                          'realtime','_realtime','supabase_functions','supabase_migrations','vault','pgsodium','pgsodium_masks','pgbouncer','_analytics')
    and n.nspname not like 'pg_%' and c.relname not like 'sns_r119_%'
)
select 1 as "#", 'محل' as "النوع", coalesce(u.email, o.id::text) as "الاسم",
       case when o.id = keep.org then 'هيفضل (محل الأقمشة)'
            when lower(u.email) = keep.admin_email then 'هيتمسح (محل الأدمن التجريبي — الحساب نفسه هيفضل)'
            when a.last_record > now() - interval '3 days' then 'هيوقف التنفيذ: اتشغّل في آخر ٣ أيام'
            else 'هيتمسح' end as "القرار",
       'اسمه ' || coalesce(nullif(o.name, ''), '-') || ' · ' || a.records || ' سجل · ' || a.members || ' عضو · آخر تعديل ' ||
       coalesce(to_char(a.last_record at time zone 'Africa/Cairo', 'YYYY-MM-DD'), '-') as "التفاصيل"
from public.orgs o cross join keep join activity a on a.id = o.id left join auth.users u on u.id = o.owner_id
union all
select 2, 'حساب', coalesce(u.email, r.id::text),
       case when r.id in (select id from keep_users) then 'هيفضل (في محل الأقمشة)'
            when lower(u.email) = (select admin_email from keep) then 'هيفضل (أدمن النظام — من غيره مفيش لوحة اشتراكات)'
            when r.id in (select id from reviewers) then 'هيفضل (مراجع اشتراكات)'
            else 'هيتمسح' end,
       'عضو في محل: ' || string_agg(distinct coalesce(ou.email, o.id::text), ', ')
from related r left join auth.users u on u.id = r.id left join public.orgs o on o.id = r.org left join auth.users ou on ou.id = o.owner_id
group by r.id, u.email
union all
select 3, 'جدول', c.sch || '.' || c.tbl, 'صفوف هتتمسح',
       ((xpath('/row/n/text()', query_to_xml(format('select count(*) as n from %I.%I where %I::text = any(%L::text[])',
         c.sch, c.tbl, c.col, (select array_agg(id::text) from targets)), false, true, '')))[1])::text || ' صف (بعمود ' || c.col || ')'
from org_cols c
union all
select 4, 'حساب من غير محل', u.email, 'هيفضل (مش مطلوب مسحه)', 'اتعمل ' || to_char(u.created_at at time zone 'Africa/Cairo', 'YYYY-MM-DD')
from auth.users u
where not exists (select 1 from public.orgs o where o.owner_id = u.id)
  and not exists (select 1 from public.org_members m where m.user_id = u.id)
order by 1, 3;
