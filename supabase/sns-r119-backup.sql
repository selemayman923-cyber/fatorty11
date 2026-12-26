-- r119: النسخ الاحتياطي اليومي من جوه قاعدة البيانات نفسها.
-- المهمة القديمة كانت بتنادي دالة على النت وبتستنى 5 ثواني بس وبتسيبها، فالمحلات اللي محدش بيفتحها ماكانش ليها نسخ.
-- دلوقتي المهمة بتاخد نسخة من كل محل مباشرة الساعة 4 الفجر بتوقيت القاهرة (2 UTC)، من غير نت ولا مفاتيح.
-- • بيحفظ المهمة القديمة زي ما هي في sns_r119_cron_backup عشان ملف الرجوع يرجّعها بالظبط.
-- • بياخد نسخة من كل المحلات حالًا. لو محل واحد فشل، كله بيتلغي ومفيش حاجة بتتغيّر.
-- بيتكرر من غير ضرر. شغّل sns-r119-backup-preflight.sql الأول.
begin;
create table if not exists public.sns_r119_cron_backup(
  jobname text primary key, schedule text not null, command text not null, saved_at timestamptz not null default now());
alter table public.sns_r119_cron_backup enable row level security;
revoke all on public.sns_r119_cron_backup from public, anon, authenticated;

create or replace function public.sns_backup_all_shops()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare shop record; done integer := 0; bad integer := 0; failed text := '';
begin
  -- sns_create_org_backup بتسمح بالنسخ لدور الخدمة؛ بنعلن الدور ده للمعاملة دي بس (true = محلي)
  perform pg_catalog.set_config('request.jwt.claim.role', 'service_role', true);
  perform pg_catalog.set_config('request.jwt.claims', '{"role":"service_role"}', true);
  for shop in select id from public.orgs order by id loop
    begin
      perform public.sns_create_org_backup(shop.id);
      done := done + 1;
    exception when others then
      bad := bad + 1;
      failed := failed || shop.id::text || ' (' || sqlerrm || ') ';
    end;
  end loop;
  perform pg_catalog.set_config('request.jwt.claim.role', '', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  if bad > 0 then
    raise exception 'SNS_BACKUP_INCOMPLETE: % of % shops backed up; failed: %', done, done + bad, failed;
  end if;
  return done;
end;
$$;
revoke all on function public.sns_backup_all_shops() from public, anon, authenticated, service_role;

-- احفظ المهمة القديمة مرة واحدة، وبعدين شيلها
insert into public.sns_r119_cron_backup(jobname, schedule, command)
select jobname, schedule, command from cron.job where jobname = 'fatorty-daily-backup'
on conflict (jobname) do nothing;
select cron.unschedule(jobid) from cron.job where jobname = 'fatorty-daily-backup';

-- المهمة الجديدة (بنفس الاسم لو اتشغّل الملف تاني بيحدّثها مش بيكررها)
select cron.unschedule(jobid) from cron.job where jobname = 'sns-daily-backup';
select cron.schedule('sns-daily-backup', '0 2 * * *', 'select public.sns_backup_all_shops()');

-- نسخة حالًا لكل المحلات — لو فيه أي فشل، الملف كله بيتلغي
select public.sns_backup_all_shops() as shops_backed_up_now;
commit;
