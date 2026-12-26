-- SNS r119 — تنضيف الخادم: يفضل محل الأقمشة بس.
-- بيمسح كل المحلات التانية وكل بياناتها، وحسابات أصحابها وأعضائها، ما عدا:
--   • أي حد في محل الأقمشة (المالك والكاشير)،
--   • أدمن النظام (selemayman923@gmail.com) ومراجعين الاشتراكات — من غيرهم مفيش لوحة اشتراكات،
--   • أي حساب ليه سجل جوه بيانات محل الأقمشة (عشان ولا سطر في محل الأقمشة يتغيّر).
-- قبل المسح كل صف بيتنسخ في جدول أرشيف مقفول (sns_r119_deleted_shops)، وملف الرجوع بيرجّع كله.
-- كله في عملية واحدة: لو أي خطوة وقفت، ولا حاجة بتتمسح. تشغيله مرتين آمن (المرة التانية مابتلاقيش حاجة).
-- بيوقف لو: محل الأقمشة مش موجود أو فاضي، أو أي محل تاني اتشغّل في آخر ٣ أيام (ما عدا محل الأدمن التجريبي).
set lock_timeout = '5s';

create table if not exists public.sns_r119_deleted_shops (
  id bigserial primary key,
  source text not null,
  row_data jsonb not null,
  archived_at timestamptz not null default now(),
  restored_at timestamptz
);
alter table public.sns_r119_deleted_shops enable row level security;
revoke all on public.sns_r119_deleted_shops from public, anon, authenticated, service_role;
revoke all on sequence public.sns_r119_deleted_shops_id_seq from public, anon, authenticated, service_role;

do $cleanup$
declare
  keep_org constant uuid := 'b1d7362e-d030-4ace-96b3-6985b2af8d18';
  keep_owner constant text := 'esmaailbadran01@gmail.com';
  admin_email constant text := 'selemayman923@gmail.com';
  targets text[];
  doomed text[];
  kept text[];
  busy text;
  cr record;
  tr record;
  affected bigint;
  pass int;
  progress boolean;
  blocked int;
  deleted_rows bigint := 0;
begin
  if not exists (select 1 from public.orgs o join auth.users u on u.id = o.owner_id
                 where o.id = keep_org and lower(u.email) = keep_owner) then
    raise exception 'SNS_KEEP_SHOP_MISSING: محل الأقمشة أو صاحبه مش موجود — مفيش حاجة اتمسحت';
  end if;
  if not exists (select 1 from public.v2_records where org_id = keep_org) then
    raise exception 'SNS_KEEP_SHOP_EMPTY: محل الأقمشة فاضي على الخادم — وقفنا احتياطًا';
  end if;

  select coalesce(array_agg(id::text), '{}') into targets from public.orgs where id <> keep_org;
  if cardinality(targets) = 0 then
    raise notice 'مفيش محلات تانية — الخادم متنضف قبل كده';
    return;
  end if;

  -- محل الأدمن نفسه (تجربة صاحب البرنامج) بيتمسح حتى لو اتشغّل قريب، لأن صاحب البرنامج اختار مسحه
  select string_agg(coalesce(u.email, o.id::text), ', ') into busy
  from public.orgs o left join auth.users u on u.id = o.owner_id
  where o.id::text = any(targets)
    and coalesce(lower(u.email), '') <> admin_email
    and exists (select 1 from public.v2_records r where r.org_id = o.id and r.updated_at > now() - interval '3 days');
  if busy is not null then
    raise exception 'SNS_SHOP_STILL_ACTIVE: المحلات دي اتشغّلت في آخر ٣ أيام: % — مفيش حاجة اتمسحت', busy;
  end if;

  -- الحسابات: أصحاب وأعضاء المحلات اللي هتتمسح، من غير المحميين
  select coalesce(array_agg(distinct x.id::text), '{}') into doomed
  from (select owner_id as id from public.orgs where id::text = any(targets)
        union select user_id from public.org_members where org_id::text = any(targets)) x
  where x.id is not null
    and x.id not in (select owner_id from public.orgs where id = keep_org
                     union select user_id from public.org_members where org_id = keep_org)
    and x.id not in (select id from auth.users where lower(email) = admin_email);
  if to_regclass('public.sns_billing_reviewers') is not null then
    execute 'select coalesce(array_agg(u), ''{}'') from unnest($1::text[]) u
             where u not in (select user_id::text from public.sns_billing_reviewers)' into doomed using doomed;
  end if;

  -- الأعمدة: كل عمود بيشاور على محل، وكل عمود بيشاور على حساب
  drop table if exists pg_temp.r119_cols;
  create temp table r119_cols (sch text, tbl text, col text, kind text, user_col text);
  insert into r119_cols(sch, tbl, col, kind)
  select distinct n.nspname, c.relname, a.attname, 'org'
  from pg_constraint k
  join pg_class c on c.oid = k.conrelid join pg_namespace n on n.oid = c.relnamespace
  join pg_attribute a on a.attrelid = k.conrelid and a.attnum = k.conkey[1]
  where k.contype = 'f' and k.confrelid = 'public.orgs'::regclass and cardinality(k.conkey) = 1
  union
  select n.nspname, c.relname, a.attname, 'org'
  from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace
  where a.attname = 'org_id' and not a.attisdropped and c.relkind = 'r'
    and n.nspname not in ('pg_catalog','information_schema','auth','storage','cron','net','extensions','graphql','graphql_public',
                          'realtime','_realtime','supabase_functions','supabase_migrations','vault','pgsodium','pgsodium_masks','pgbouncer','_analytics')
    and n.nspname not like 'pg_%' and c.relname not like 'sns_r119_%';

  -- أعمدة الحسابات (مفتاح لـauth.users أو اسمها user_id)
  insert into r119_cols(sch, tbl, col, kind)
  select distinct x.sch, x.tbl, x.col, 'user' from (
    select n.nspname as sch, c.relname as tbl, a.attname as col
    from pg_constraint k
    join pg_class c on c.oid = k.conrelid join pg_namespace n on n.oid = c.relnamespace
    join pg_attribute a on a.attrelid = k.conrelid and a.attnum = k.conkey[1]
    where k.contype = 'f' and k.confrelid = 'auth.users'::regclass and cardinality(k.conkey) = 1
      and n.nspname not in ('auth','storage','realtime','_realtime','supabase_functions','vault','pgsodium')
    union
    select n.nspname, c.relname, a.attname
    from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace
    where a.attname = 'user_id' and not a.attisdropped and c.relkind = 'r'
      and n.nspname not in ('pg_catalog','information_schema','auth','storage','cron','net','extensions','graphql','graphql_public',
                            'realtime','_realtime','supabase_functions','supabase_migrations','vault','pgsodium','pgsodium_masks','pgbouncer','_analytics')
      and n.nspname not like 'pg_%' and c.relname not like 'sns_r119_%'
  ) x;

  -- أي حساب ليه سطر جوه بيانات محل الأقمشة بيفضل (عشان مسحه مايغيّرش ولا سطر هناك)
  for cr in select u.sch, u.tbl, u.col as ucol, o.col as ocol
           from r119_cols u join r119_cols o on o.sch = u.sch and o.tbl = u.tbl and o.kind = 'org'
           where u.kind = 'user' loop
    execute format('select coalesce(array_agg(distinct t.%I::text), ''{}'') from %I.%I t where t.%I::text = %L and t.%I::text = any($1)',
                   cr.ucol, cr.sch, cr.tbl, cr.ocol, keep_org, cr.ucol) into kept using doomed;
    if cardinality(kept) > 0 then
      raise notice 'حسابات هتفضل لأن ليها سطور في محل الأقمشة (%.%): %', cr.sch, cr.tbl, kept;
      select coalesce(array_agg(u), '{}') into doomed from unnest(doomed) u where u <> all(kept);
    end if;
  end loop;

  -- ١) أرشيف لكل صف قبل المسح
  for cr in select * from r119_cols where kind = 'org' loop
    execute format('insert into public.sns_r119_deleted_shops(source, row_data) select %L, to_jsonb(t) from %I.%I t where t.%I::text = any($1)',
                   cr.sch || '.' || cr.tbl, cr.sch, cr.tbl, cr.col) using targets;
  end loop;
  -- جداول الحسابات اللي مالهاش عمود محل، والسطور اللي من غير محل في جداول المحلات
  for cr in select u.* , exists (select 1 from r119_cols o where o.sch = u.sch and o.tbl = u.tbl and o.kind = 'org') as has_org,
                  (select o.col from r119_cols o where o.sch = u.sch and o.tbl = u.tbl and o.kind = 'org' limit 1) as ocol
           from r119_cols u where u.kind = 'user' loop
    if cr.has_org then
      execute format('insert into public.sns_r119_deleted_shops(source, row_data) select %L, to_jsonb(t) from %I.%I t where t.%I is null and t.%I::text = any($1)',
                     cr.sch || '.' || cr.tbl, cr.sch, cr.tbl, cr.ocol, cr.col) using doomed;
    else
      execute format('insert into public.sns_r119_deleted_shops(source, row_data) select %L, to_jsonb(t) from %I.%I t where t.%I::text = any($1)',
                     cr.sch || '.' || cr.tbl, cr.sch, cr.tbl, cr.col) using doomed;
    end if;
  end loop;
  insert into public.sns_r119_deleted_shops(source, row_data)
  select 'public.orgs', to_jsonb(o) from public.orgs o where o.id::text = any(targets);
  insert into public.sns_r119_deleted_shops(source, row_data)
  select 'auth.users', to_jsonb(u) from auth.users u where u.id::text = any(doomed);
  if to_regclass('auth.identities') is not null then
    insert into public.sns_r119_deleted_shops(source, row_data)
    select 'auth.identities', to_jsonb(i) from auth.identities i where i.user_id::text = any(doomed);
  end if;

  -- ٢) نوقف تريجرات الحماية على الجداول دي أثناء المسح بس (بترجع زي ما كانت بالظبط في آخر العملية)
  drop table if exists pg_temp.r119_triggers;
  create temp table r119_triggers as
  select n.nspname as sch, c.relname as tbl, g.tgname as tg, g.tgenabled as mode
  from pg_trigger g join pg_class c on c.oid = g.tgrelid join pg_namespace n on n.oid = c.relnamespace
  where not g.tgisinternal and g.tgenabled <> 'D'
    and (n.nspname::text, c.relname::text) in (select sch, tbl from r119_cols union select 'public'::text, 'orgs'::text);
  for tr in select * from r119_triggers loop
    execute format('alter table %I.%I disable trigger %I', tr.sch, tr.tbl, tr.tg);
  end loop;

  -- ٣) المسح: الجداول الفرعية الأول؛ لو جدول لسه عليه سطور مربوطة بيتعاد في اللفة الجاية
  for pass in 1..12 loop
    progress := false; blocked := 0;
    for cr in select u.*, (select o.col from r119_cols o where o.sch = u.sch and o.tbl = u.tbl and o.kind = 'org' limit 1) as ocol
             from r119_cols u order by u.kind, u.sch, u.tbl loop
      begin
        if cr.kind = 'org' then
          execute format('delete from %I.%I t where t.%I::text = any($1)', cr.sch, cr.tbl, cr.col) using targets;
        elsif cr.ocol is not null then
          execute format('delete from %I.%I t where t.%I is null and t.%I::text = any($1)', cr.sch, cr.tbl, cr.ocol, cr.col) using doomed;
        else
          execute format('delete from %I.%I t where t.%I::text = any($1)', cr.sch, cr.tbl, cr.col) using doomed;
        end if;
        get diagnostics affected = row_count;
        if affected > 0 then progress := true; deleted_rows := deleted_rows + affected; end if;
      exception when foreign_key_violation then
        blocked := blocked + 1;
      end;
    end loop;
    begin
      delete from public.orgs where id::text = any(targets);
      get diagnostics affected = row_count;
      if affected > 0 then progress := true; deleted_rows := deleted_rows + affected; end if;
    exception when foreign_key_violation then
      blocked := blocked + 1;
    end;
    exit when blocked = 0;
    if not progress then
      raise exception 'SNS_CLEANUP_STUCK: فيه سطور مربوطة ببعض ومش راضية تتمسح — مفيش حاجة اتمسحت';
    end if;
  end loop;
  if exists (select 1 from public.orgs where id::text = any(targets)) then
    raise exception 'SNS_CLEANUP_STUCK: المحلات لسه موجودة — مفيش حاجة اتمسحت';
  end if;

  delete from auth.users where id::text = any(doomed);
  get diagnostics affected = row_count;

  -- ٤) التريجرات ترجع زي ما كانت
  for tr in select * from r119_triggers loop
    execute format('alter table %I.%I enable %s trigger %I', tr.sch, tr.tbl,
                   case tr.mode when 'A' then 'always' when 'R' then 'replica' else '' end, tr.tg);
  end loop;

  -- ٥) محل الأقمشة لسه سليم
  if not exists (select 1 from public.orgs where id = keep_org) or not exists (select 1 from public.v2_records where org_id = keep_org) then
    raise exception 'SNS_KEEP_SHOP_TOUCHED — رجعنا كل حاجة';
  end if;
  raise notice 'اتمسح % محل، % حساب، % سطر — والأرشيف فيه نسخة من كله', cardinality(targets), affected, deleted_rows;
end
$cleanup$;

select 'المحلات الباقية (بإيميل صاحبها)' as "البند", string_agg(coalesce(u.email, o.id::text), ', ') as "النتيجة"
from public.orgs o left join auth.users u on u.id = o.owner_id
union all
select 'الحسابات الباقية', count(*)::text from auth.users
union all
select 'سطور في الأرشيف', count(*)::text from public.sns_r119_deleted_shops where restored_at is null;
