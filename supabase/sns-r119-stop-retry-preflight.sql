-- r119 إيقاف الإعادة اللانهائية — فحص قبل التركيب: قراءة بس.
-- بيعرض كل دالة على الخادم بترمي الخطأ بالكود 40001 (اللي بيخلّي خادم الطلبات يعيد الطلب للأبد).
select p.oid::regprocedure::text as function_name,
       (length(pg_get_functiondef(p.oid)) - length(replace(pg_get_functiondef(p.oid), '40001', ''))) / 5 as times_used,
       to_regclass('public.sns_r119_fn_backup') is not null as already_installed
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.prokind = 'f' and p.prosrc ~ '40001'
order by 1;
