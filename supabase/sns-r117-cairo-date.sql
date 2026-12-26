-- r117: «تاريخ الخادم» — sns_apply_party_balances كانت بترفض تاريخ النهارده بين 12 و2 الفجر بتوقيت القاهرة،
-- لأنها بتقارن بـcurrent_date (توقيت جلسة الخادم = UTC). التصليح: نقارن بتاريخ القاهرة زي r76.
-- شغّل sns-r117-preflight.sql الأول. الملف ده بيتكرر من غير ضرر: لو الدالة متصلّحة قبل كده مابيعملش حاجة.
-- بيعدّل الشرط بس في تعريف الدالة الموجود على الخادم (من غير ما يلمس أي حاجة تانية فيها).
begin;
do $$
declare
  fn regprocedure:='public.sns_apply_party_balances(uuid,text,date,text,text,text,jsonb)'::regprocedure;
  def text;
  old_check constant text:='p_date>current_date';
  new_check constant text:='p_date>(statement_timestamp() at time zone ''Africa/Cairo'')::date';
begin
  def:=pg_catalog.pg_get_functiondef(fn);
  if position(new_check in def)>0 then
    raise notice 'r117: sns_apply_party_balances already uses the Cairo date — nothing to do';
    return;
  end if;
  if position(old_check in def)=0 then
    raise exception 'r117: unexpected sns_apply_party_balances definition — stop and review (preflight)';
  end if;
  execute replace(def,old_check,new_check);
  raise notice 'r117: sns_apply_party_balances now compares with the Cairo date';
end;
$$;
commit;
