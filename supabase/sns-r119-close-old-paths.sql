-- r119: قفل طرق الكتابة القديمة اللي بتعدّي كل فحوصات الخادم وبتسحب المعالج:
--   • الدالة القديمة v2_apply_changes (النسخة الحالية بتستخدم sns_apply_changes_checked بس)
--   • الكتابة المباشرة في v2_records و v2_settings و v2_backups (النسخة الحالية مابتكتبش مباشر خالص)
-- بيحفظ الصلاحيات القديمة في sns_r119_grant_backup قبل ما يشيلها، فـ sns-r119-rollback.sql بيرجّعها بالظبط.
-- بيتكرر من غير ضرر. شغّل sns-r119-preflight.sql الأول.
begin;
create table if not exists public.sns_r119_grant_backup(
  object text not null, role text not null, privilege text not null, saved_at timestamptz not null default now(),
  primary key(object,role,privilege));
alter table public.sns_r119_grant_backup enable row level security;
revoke all on public.sns_r119_grant_backup from public, anon, authenticated;
do $$
declare f record; t text; r text; priv text;
begin
  for f in select 'public.'||quote_ident(p.proname)||'('||oidvectortypes(p.proargtypes)||')' sig, p.oid from pg_proc p join pg_namespace n on n.oid=p.pronamespace
           where n.nspname='public' and p.proname='v2_apply_changes' loop
    foreach r in array array['public','anon','authenticated'] loop
      if has_function_privilege(r,f.oid,'EXECUTE') then
        insert into public.sns_r119_grant_backup(object,role,privilege) values (f.sig,r,'EXECUTE') on conflict do nothing;
      end if;
    end loop;
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
  end loop;
  foreach t in array array['public.v2_records','public.v2_settings','public.v2_backups'] loop
    if to_regclass(t) is null then continue; end if;
    foreach r in array array['anon','authenticated'] loop
      foreach priv in array array['INSERT','UPDATE','DELETE'] loop
        if has_table_privilege(r,t,priv) then
          insert into public.sns_r119_grant_backup(object,role,privilege) values (t,r,priv) on conflict do nothing;
        end if;
      end loop;
    end loop;
    execute format('revoke insert, update, delete, truncate on table %s from public, anon, authenticated', t);
  end loop;
end $$;
commit;
