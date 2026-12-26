-- r119 preflight: قراءة بس. شغّله قبل sns-r119-close-old-paths.sql. كل السطور لازم ok = true (ما عدا «معلومة»).
select 'checked sync exists and is security definer (sns_apply_changes_checked)' as check_name,
  coalesce((select bool_and(p.prosecdef) from pg_proc p join pg_namespace n on n.oid=p.pronamespace
            where n.nspname='public' and p.proname='sns_apply_changes_checked'),false) as ok
union all
select 'no other server function writes v2_records / v2_settings without security definer (the revoke would break it)',
  not exists (select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and not p.prosecdef and p.proname<>'v2_apply_changes'
      and p.prosrc ~* '(insert\s+into|update|delete\s+from)\s+(public\.)?v2_(records|settings)\b')
union all
select 'معلومة: old function v2_apply_changes still callable by app users',
  exists (select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname='v2_apply_changes'
      and (has_function_privilege('authenticated',p.oid,'EXECUTE') or has_function_privilege('anon',p.oid,'EXECUTE')))
union all
select 'معلومة: app users can still write the tables directly',
  exists (select 1 from (values ('public.v2_records'),('public.v2_settings'),('public.v2_backups')) t(tbl)
    cross join (values ('anon'),('authenticated')) r(rolname)
    where to_regclass(t.tbl) is not null
      and (has_table_privilege(r.rolname,t.tbl,'INSERT') or has_table_privilege(r.rolname,t.tbl,'UPDATE') or has_table_privilege(r.rolname,t.tbl,'DELETE')))
union all
select 'معلومة: r119 already installed', to_regclass('public.sns_r119_grant_backup') is not null;
