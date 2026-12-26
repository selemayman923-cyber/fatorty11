-- r119 إيقاف الإعادة — رجوع: بيرجّع تعريف كل دالة زي ما كان قبل التصليح بالظبط (من sns_r119_fn_backup). بيتكرر من غير ضرر.
-- تحذير: الرجوع بيرجّع خطر الإعادة اللانهائية. استخدمه بس لو الدالة نفسها بقت بتغلط بعد التصليح.
begin;
do $$
declare b record;
begin
  if to_regclass('public.sns_r119_fn_backup') is null then raise notice 'nothing saved'; return; end if;
  for b in execute 'select fn, definition from public.sns_r119_fn_backup' loop
    execute b.definition;
  end loop;
end $$;
commit;
