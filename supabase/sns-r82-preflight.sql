-- قراءة فقط: هل دالة توافر المخازن r82 متركبة وصلاحياتها صح؟ (آمنة لو الدالة مش موجودة)
with f as (select to_regprocedure('public.sns_warehouse_availability(uuid,text)') as oid)
select
  f.oid is not null as availability_installed,
  coalesce(case when f.oid is not null then has_function_privilege('authenticated',f.oid,'EXECUTE') end,false) as authenticated_ready,
  coalesce(case when f.oid is not null then has_function_privilege('anon',f.oid,'EXECUTE') end,false) as anon_ready
from f;
