-- r119 rollback: يرجّع الصلاحيات اللي sns-r119-close-old-paths.sql شالها، من الجدول اللي اتحفظت فيه. بيتكرر من غير ضرر.
begin;
do $$
declare g record;
begin
  if to_regclass('public.sns_r119_grant_backup') is null then raise notice 'r119 rollback: nothing saved — nothing to do'; return; end if;
  for g in select * from public.sns_r119_grant_backup loop
    -- PUBLIC كلمة محجوزة مش اسم دور، فمابتتكتبش بين علامات تنصيص
    if g.privilege='EXECUTE' then
      if to_regprocedure(g.object) is not null then execute format('grant execute on function %s to %s', g.object, case when g.role='public' then 'public' else quote_ident(g.role) end); end if;
    elsif to_regclass(g.object) is not null then
      execute format('grant %s on table %s to %s', lower(g.privilege), g.object, case when g.role='public' then 'public' else quote_ident(g.role) end);
    end if;
  end loop;
end $$;
commit;
