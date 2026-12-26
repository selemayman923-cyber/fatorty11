-- SNS r119 — رجوع التنضيف: بيرجّع كل المحلات والحسابات اللي اتمسحت من الأرشيف (sns_r119_deleted_shops).
-- الحسابات بترجع بنفس كلمة السر. محل الأقمشة مابيتلمسش. تشغيله مرتين آمن (اللي رجع مابيرجعش تاني).
set lock_timeout = '5s';

do $restore$
declare
  src text;
  cols text;
  tr record;
  pass int;
  progress boolean;
  blocked int;
  affected bigint;
  restored bigint := 0;
begin
  if to_regclass('public.sns_r119_deleted_shops') is null then
    raise notice 'مفيش أرشيف — مفيش حاجة ترجع';
    return;
  end if;
  if not exists (select 1 from public.sns_r119_deleted_shops where restored_at is null) then
    raise notice 'كل اللي في الأرشيف رجع قبل كده';
    return;
  end if;

  -- تريجرات الحماية تقف أثناء الرجوع بس، على الجداول اللي راجعلها بيانات
  drop table if exists pg_temp.r119_triggers;
  create temp table r119_triggers as
  select n.nspname as sch, c.relname as tbl, g.tgname as tg, g.tgenabled as mode
  from pg_trigger g join pg_class c on c.oid = g.tgrelid join pg_namespace n on n.oid = c.relnamespace
  where not g.tgisinternal and g.tgenabled <> 'D' and n.nspname <> 'auth'
    and (n.nspname::text || '.' || c.relname::text) in (select distinct source from public.sns_r119_deleted_shops where restored_at is null);
  for tr in select * from r119_triggers loop
    execute format('alter table %I.%I disable trigger %I', tr.sch, tr.tbl, tr.tg);
  end loop;

  for pass in 1..12 loop
    progress := false; blocked := 0;
    for src in
      select a.source from public.sns_r119_deleted_shops a where a.restored_at is null
      group by a.source
      order by case a.source when 'auth.users' then 0 when 'auth.identities' then 1 when 'public.orgs' then 2 else 3 end, a.source
    loop
      select string_agg(quote_ident(column_name), ', ' order by ordinal_position) into cols
      from information_schema.columns
      where table_schema = split_part(src, '.', 1) and table_name = split_part(src, '.', 2) and is_generated = 'NEVER';
      if cols is null then
        raise exception 'SNS_RESTORE_TABLE_MISSING: الجدول % مش موجود', src;
      end if;
      begin
        execute format('insert into %s (%s) overriding system value select %s from (select distinct row_data from public.sns_r119_deleted_shops where source = %L and restored_at is null) a, lateral jsonb_populate_record(null::%s, a.row_data) r on conflict do nothing',
                       src, cols, cols, src, src);
        get diagnostics affected = row_count;
        restored := restored + affected;
        update public.sns_r119_deleted_shops set restored_at = now() where source = src and restored_at is null;
        progress := true;
      exception when foreign_key_violation then
        blocked := blocked + 1;
      end;
    end loop;
    exit when blocked = 0;
    if not progress then
      raise exception 'SNS_RESTORE_STUCK: فيه سطور مستنية بعض — مفيش حاجة رجعت';
    end if;
  end loop;

  for tr in select * from r119_triggers loop
    execute format('alter table %I.%I enable %s trigger %I', tr.sch, tr.tbl,
                   case tr.mode when 'A' then 'always' when 'R' then 'replica' else '' end, tr.tg);
  end loop;
  raise notice 'رجع % سطر', restored;
end
$restore$;

select 'المحلات (بإيميل صاحبها)' as "البند", string_agg(coalesce(u.email, o.id::text), ', ') as "النتيجة"
from public.orgs o left join auth.users u on u.id = o.owner_id
union all
select 'الحسابات', count(*)::text from auth.users;
