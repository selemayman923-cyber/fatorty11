-- r109: تعديل مدة الاشتراك بالأيام من لوحة الأدمن (زيادة / خصم / مدة جديدة) + سجل التعديلات.
-- الواجهة كانت بتنادي sns_admin_subscription_days من r30، لكن الدالة ماكانتش موجودة في ملفات الخادم،
-- فالتعديل ماكانش بيوصل للمحل. الملف ده بيضيفها هي وسجلها.
--
-- قبل التشغيل: شغّل supabase/sns-r109-preflight.sql (قراءة بس) واتأكد إن كل السطور ok.
-- الملف بيتشغل أكتر من مرة من غير مشاكل. للرجوع: supabase/sns-r109-rollback.sql.
-- محتاج sns-manual-billing.sql يكون متركّب (جدول sns_billing_reviewers).
begin;

do $$
begin
  if pg_catalog.to_regclass('public.subscriptions') is null
    or pg_catalog.to_regclass('public.sns_billing_reviewers') is null
    or pg_catalog.to_regclass('public.orgs') is null then
    raise exception 'SNS_R109_NEEDS_MANUAL_BILLING';
  end if;
end;
$$;

create table if not exists public.sns_subscription_adjustments (
  id bigint generated always as identity primary key,
  org_id uuid not null references public.orgs(id) on delete cascade,
  actor uuid not null,
  mode text not null check (mode in ('add','subtract','set')),
  days integer not null check (days between 1 and 3650),
  reason text not null check (pg_catalog.length(pg_catalog.btrim(reason)) between 1 and 500),
  previous_expiry timestamptz,
  new_expiry timestamptz not null,
  status text,
  created_at timestamptz not null default now()
);
create index if not exists sns_subscription_adjustments_org_time
  on public.sns_subscription_adjustments(org_id, created_at desc);
alter table public.sns_subscription_adjustments enable row level security;
revoke all on public.sns_subscription_adjustments from public, anon, authenticated;

-- المعاينة: من غير p_preview_at بترجع الحساب بس ومابتكتبش حاجة.
-- الحفظ: بيبعت نفس p_preview_at وتاريخ الانتهاء والحالة اللي شافها في المعاينة؛ لو الاشتراك اتغيّر في النص
-- (تحويل اتقبل، أو أدمن تاني عدّل) بيرفض برسالة واضحة (P0001) عشان مايتكتبش تاريخ على أساس قديم.
create or replace function public.sns_admin_subscription_days(
  p_org uuid, p_mode text, p_days integer,
  p_reason text default null, p_expected_expiry timestamptz default null,
  p_expected_status text default null, p_preview_at timestamptz default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  sub public.subscriptions%rowtype;
  saving boolean := p_preview_at is not null;
  clean_reason text := pg_catalog.btrim(coalesce(p_reason,''));
  base_at timestamptz;
  next_expiry timestamptz;
  shift interval;
begin
  if actor is null or not exists (select 1 from public.sns_billing_reviewers where user_id = actor) then
    raise exception 'SNS_BILLING_FORBIDDEN' using errcode = '42501';
  end if;
  if p_org is null or p_mode is null or p_mode not in ('add','subtract','set')
    or p_days is null or p_days < 1 or p_days > 3650 then
    raise exception 'SNS_BILLING_INVALID' using errcode = '22023';
  end if;
  if saving and (clean_reason = '' or pg_catalog.length(clean_reason) > 500) then
    raise exception 'SNS_BILLING_INVALID' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_org::text, 0));
  select * into sub from public.subscriptions where org_id = p_org for update;
  if not found then
    raise exception 'SNS_BILLING_MISSING' using errcode = '22023';
  end if;

  if saving then
    if p_preview_at > now() + interval '2 minutes' or p_preview_at < now() - interval '30 minutes' then
      raise exception 'SNS_BILLING_PREVIEW_STALE' using errcode = 'P0001';
    end if;
    if sub.expires_at is distinct from p_expected_expiry
      or sub.status::text is distinct from p_expected_status then
      raise exception 'SNS_BILLING_CHANGED' using errcode = 'P0001';
    end if;
    base_at := p_preview_at;
  else
    base_at := now();
  end if;

  shift := pg_catalog.make_interval(days => p_days);
  next_expiry := case p_mode
    when 'add' then coalesce(sub.expires_at, base_at) + shift
    when 'subtract' then coalesce(sub.expires_at, base_at) - shift
    else base_at + shift
  end;

  if saving then
    update public.subscriptions set expires_at = next_expiry where org_id = p_org;
    insert into public.sns_subscription_adjustments
      (org_id, actor, mode, days, reason, previous_expiry, new_expiry, status)
      values (p_org, actor, p_mode, p_days, clean_reason, sub.expires_at, next_expiry, sub.status::text);
    insert into public.sns_billing_history values (p_org) on conflict do nothing;
  end if;

  return pg_catalog.jsonb_build_object(
    'previous_expiry', sub.expires_at,
    'expires_at', next_expiry,
    'status', sub.status::text,
    'plan', sub.plan::text,
    'preview_at', base_at,
    'expired', next_expiry <= now(),
    'saved', saving
  );
end;
$$;

-- سجل تعديلات المدة: لمنشأة واحدة أو آخر التعديلات لكل المنشآت.
create or replace function public.sns_admin_subscription_log(p_org uuid default null, p_limit integer default 50)
returns table(id bigint, org_id uuid, shop text, mode text, days integer, reason text,
  previous_expiry timestamptz, new_expiry timestamptz, status text, actor uuid, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not exists (select 1 from public.sns_billing_reviewers where user_id = auth.uid()) then
    raise exception 'SNS_BILLING_FORBIDDEN' using errcode = '42501';
  end if;
  return query
    select a.id, a.org_id, o.name::text, a.mode, a.days, a.reason, a.previous_expiry, a.new_expiry,
      a.status, a.actor, a.created_at
    from public.sns_subscription_adjustments a
    left join public.orgs o on o.id = a.org_id
    where p_org is null or a.org_id = p_org
    order by a.created_at desc, a.id desc
    limit greatest(1, least(coalesce(p_limit, 50), 200));
end;
$$;

revoke all on function public.sns_admin_subscription_days(uuid,text,integer,text,timestamptz,text,timestamptz),
  public.sns_admin_subscription_log(uuid,integer) from public, anon, authenticated;
grant execute on function public.sns_admin_subscription_days(uuid,text,integer,text,timestamptz,text,timestamptz),
  public.sns_admin_subscription_log(uuid,integer) to authenticated;
commit;
