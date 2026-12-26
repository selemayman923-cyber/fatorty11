-- SNS r122 — رجوع تقوية الأمان: بيرجّع الصلاحيات زي ما كانت من sns_r122_grant_backup. مابيلمسش أي بيانات.
-- ⚠️ ده بيرجّع الثغرات تاني. ماتشغّلهوش غير لو صاحب البرنامج طلب.
do $rollback$
declare g record; target text;
begin
  if to_regclass('public.sns_r122_grant_backup') is null then raise notice 'مفيش حاجة ترجع'; return; end if;
  for g in select * from public.sns_r122_grant_backup loop
    target := split_part(g.object, ':', 2);
    if g.object like 'table:%' then
      execute format('grant %s on %s to %s', g.privilege, target, case when g.role = 'PUBLIC' then 'public' else quote_ident(g.role) end);
    else
      execute format('grant execute on function %s to %s', target, case when g.role = 'PUBLIC' then 'public' else quote_ident(g.role) end);
    end if;
  end loop;
end
$rollback$;
select count(*) as "صلاحيات رجعت" from public.sns_r122_grant_backup;
