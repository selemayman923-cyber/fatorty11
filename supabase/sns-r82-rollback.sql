-- يرجع r82 في بيئة جديدة بس. متشغلهوش على الإنتاج: الدالة هناك كانت موجودة قبل r82 والواجهة بتعتمد عليها.
begin;
drop function if exists public.sns_warehouse_availability(uuid,text);
commit;
