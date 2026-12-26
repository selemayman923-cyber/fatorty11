-- r117 rollback: يرجّع sns_apply_party_balances للمقارنة القديمة بـcurrent_date (UTC). بيتكرر من غير ضرر.
-- بعد الرجوع، شاشة «تصفية / تسوية الحساب» لسه شغالة (بتعيد بتاريخ الخادم لو اترفض)، بس القيد بين 12 و2 الفجر هيتسجل بتاريخ امبارح.
begin;
do $$
declare
  fn regprocedure:='public.sns_apply_party_balances(uuid,text,date,text,text,text,jsonb)'::regprocedure;
  def text;
  old_check constant text:='p_date>current_date';
  new_check constant text:='p_date>(statement_timestamp() at time zone ''Africa/Cairo'')::date';
begin
  def:=pg_catalog.pg_get_functiondef(fn);
  if position(new_check in def)=0 then
    raise notice 'r117 rollback: already on the old check — nothing to do';
    return;
  end if;
  execute replace(def,new_check,old_check);
end;
$$;
commit;
