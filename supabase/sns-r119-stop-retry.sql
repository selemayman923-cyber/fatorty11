-- r119: إيقاف الإعادة اللانهائية اللي ملت المعالج وقفلت الحسابات.
-- أي دالة بترمي خطأ بالكود 40001 (serialization_failure) خادم الطلبات (PostgREST) بيفتكره عطل مؤقت ويعيد الطلب للأبد.
-- التصليح: نفس الرسالة بالظبط (SNS_SYNC_CONFLICT وغيرها) بس بكود الخطأ العادي P0001، فالبرنامج بيفهمها زي الأول.
-- بيحفظ تعريف كل دالة قبل ما يغيّرها في sns_r119_fn_backup، وsns-r119-stop-retry-rollback.sql بيرجّعها بالظبط.
-- بيتكرر من غير ضرر: المرة التانية مابيلاقيش حاجة يغيّرها.
begin;
create table if not exists public.sns_r119_fn_backup(
  fn text primary key, definition text not null, saved_at timestamptz not null default now());
alter table public.sns_r119_fn_backup enable row level security;
revoke all on public.sns_r119_fn_backup from public, anon, authenticated;
do $$
declare f record; def text; fixed text; n integer := 0;
begin
  for f in select p.oid, p.oid::regprocedure::text sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.prokind = 'f' and p.prosrc ~ '40001' loop
    def := pg_get_functiondef(f.oid);
    fixed := regexp_replace(def, 'errcode(\s*)=(\s*)''40001''', 'errcode\1=\2''P0001''', 'gi');
    if fixed = def then
      raise notice 'r119: % mentions 40001 but not as an error code — left as is', f.sig;
      continue;
    end if;
    insert into public.sns_r119_fn_backup(fn, definition) values (f.sig, def) on conflict (fn) do nothing;
    execute fixed;
    n := n + 1;
  end loop;
  raise notice 'r119: % functions now raise their errors with P0001', n;
end $$;
commit;

-- الطلبات اللي لسه بتتعاد من قبل التصليح: نقفلها عشان الطابور يفضى حالًا (الأجهزة بتعيد المحاولة لوحدها بعدها)
select count(pg_terminate_backend(pid)) as stopped_stuck_requests
from pg_stat_activity
where usename = 'authenticator' and state <> 'idle' and pid <> pg_backend_pid()
  and query ilike '%p_upserts%';
