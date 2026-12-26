-- Apply after checked sync and accounting period protection on a staging copy.
begin;

create table if not exists public.sns_party_balance_editors (
  org_id uuid not null references public.orgs(id) on delete cascade,
  user_id uuid not null,
  primary key (org_id,user_id)
);
create table if not exists public.sns_party_balance_context (
  backend_pid integer primary key,
  org_id uuid not null
);
revoke all on public.sns_party_balance_editors, public.sns_party_balance_context from public, anon, authenticated;
alter table public.sns_party_balance_editors enable row level security;
alter table public.sns_party_balance_context enable row level security;

create or replace function public.sns_can_manage_party_balances(p_org uuid)
returns boolean language sql stable security definer set search_path=''
as $$
  select exists(select 1 from public.orgs where id=p_org and owner_id=auth.uid())
    or exists(select 1 from public.sns_party_balance_editors e join public.org_members m using(org_id,user_id)
      where e.org_id=p_org and e.user_id=auth.uid() and m.role in ('manager','accountant') and m.branch_id is null);
$$;

create or replace function public.sns_grant_party_balance_editor(p_org uuid,p_user uuid,p_grant boolean)
returns void language plpgsql security definer set search_path=''
as $$
begin
  if not exists(select 1 from public.orgs where id=p_org and owner_id=auth.uid()) then
    raise exception 'SNS_BALANCE_FORBIDDEN' using errcode='42501';
  end if;
  if p_grant is true then
    if not exists(select 1 from public.org_members where org_id=p_org and user_id=p_user
      and role in ('manager','accountant') and branch_id is null) then
      raise exception 'SNS_BALANCE_EDITOR_INVALID' using errcode='22023';
    end if;
    insert into public.sns_party_balance_editors values(p_org,p_user) on conflict do nothing;
  else
    delete from public.sns_party_balance_editors where org_id=p_org and user_id=p_user;
  end if;
end;
$$;

-- The private context exists only during the authorized RPC in this transaction.
create or replace function public.sns_guard_party_balance_records()
returns trigger language plpgsql security definer set search_path=''
as $$
declare
  scope_org uuid:=coalesce(new.org_id,old.org_id);
  previous jsonb:=coalesce(old.data,'{}'::jsonb);
  next_row jsonb:=coalesce(new.data,'{}'::jsonb);
begin
  if scope_org is null then return coalesce(new,old); end if;
  if exists(select 1 from public.sns_party_balance_context where backend_pid=pg_backend_pid() and org_id=scope_org) then
    return coalesce(new,old);
  end if;
  if coalesce(new.kind,old.kind)='partyBalanceHistory'
    or (coalesce(new.kind,old.kind) in ('customers','suppliers') and
      (previous->'partyBalance' is distinct from next_row->'partyBalance'
       or ((previous->'openingBalance' is distinct from next_row->'openingBalance'
         or previous->'openingDate' is distinct from next_row->'openingDate')
         and not public.sns_can_manage_party_balances(scope_org)))) then
    raise exception 'SNS_BALANCE_FORBIDDEN' using errcode='42501';
  end if;
  return coalesce(new,old);
end;
$$;

drop trigger if exists sns_party_balance_guard on public.v2_records;
create trigger sns_party_balance_guard before insert or update or delete on public.v2_records
for each row execute function public.sns_guard_party_balance_records();

create or replace function public.sns_balance_normalize_name(value text)
returns text language sql immutable set search_path=''
as $$
  select btrim(regexp_replace(regexp_replace(translate(lower(coalesce(value,'')),'أإآةى','اااهي'),
    '[ً-ْٰـ]','','g'),'[[:space:]]+',' ','g'));
$$;
create or replace function public.sns_balance_normalize_phone(value text)
returns text language sql immutable set search_path=''
as $$
  select case when digits ~ '^(0020|20)1[0-9]{9}$'
    then '0'||right(digits,10) else digits end
  from (select regexp_replace(translate(coalesce(value,''),'٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹','01234567890123456789'),
    '[^0-9]','','g') as digits) normalized;
$$;

create or replace function public.sns_apply_party_balances(
  p_org uuid,p_kind text,p_date date,p_reference text,p_mode text,p_counterpart text,p_rows jsonb
)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare
  actor uuid:=auth.uid();
  entry jsonb;
  before_row jsonb;
  after_row jsonb;
  item_id text;
  audit_id text;
  batch_reference text:=upper(btrim(coalesce(p_reference,'')));
  current_balance numeric;
  before_due numeric;
  before_credit numeric;
  after_due numeric;
  after_credit numeric;
  source_due numeric;
  source_credit numeric;
  previous_net numeric;
  difference numeric;
  net numeric;
  due_change numeric;
  credit_change numeric;
  side numeric:=case when p_kind='customers' then 1 else -1 end;
  control text:=case when p_kind='customers' then '1300' else '2100' end;
  counterpart text:=case when p_mode='opening' then '3350' else p_counterpart end;
  party_name text;
  phone text;
  changed integer:=0;
  inserted integer:=0;
  replayed integer:=0;
  seen text[]:='{}';
  request_hash text;
  receipt jsonb;
  lock_date text;
begin
  if actor is null or not public.sns_can_manage_party_balances(p_org) then
    raise exception 'SNS_BALANCE_FORBIDDEN' using errcode='42501';
  end if;
  if p_kind is null or p_kind not in ('customers','suppliers') or p_mode is null
    or p_mode not in ('opening','replace','adjust') or p_date is null or p_date>(statement_timestamp() at time zone 'Africa/Cairo')::date
    or length(batch_reference) not between 3 and 100 or jsonb_typeof(p_rows) is distinct from 'array'
    or jsonb_array_length(p_rows) not between 1 and 500 then
    raise exception 'SNS_BALANCE_INVALID' using errcode='22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_org::text,0));
  request_hash:=md5(jsonb_build_array(p_kind,p_date,p_mode,counterpart,p_rows)::text);
  audit_id:='party-balance-'||md5(p_kind||'|'||batch_reference);
  select data into receipt from public.v2_records where org_id=p_org and kind='partyBalanceHistory' and local_id=audit_id;
  if found then
    if receipt->>'requestHash' is distinct from request_hash then
      raise exception 'SNS_BALANCE_REFERENCE_USED' using errcode='23505';
    end if;
    return jsonb_build_object('updated',0,'added',0,'skipped',jsonb_array_length(p_rows),'replayed',true);
  end if;
  if not exists(select 1 from public.subscriptions where org_id=p_org and status::text in ('active','trialing') and expires_at>now()) then
    raise exception 'SUB_EXPIRED';
  end if;
  select data#>>'{settings,lockBefore}' into lock_date from public.v2_settings where org_id=p_org;
  if coalesce(lock_date,'')<>'' and p_date::text<=lock_date then
    raise exception 'SNS_ACCOUNTING_PERIOD_LOCKED';
  end if;
  if counterpart is null or counterpart in ('1300','2100') or counterpart !~ '^[0-9]{3,12}$'
    or (counterpart<>'3350' and not exists(select 1 from public.v2_records
      where org_id=p_org and kind='accounts' and data->>'code'=counterpart
        and coalesce(data->>'type','') in ('equity','revenue','expense'))) then
    raise exception 'SNS_BALANCE_COUNTERPART_INVALID' using errcode='22023';
  end if;

  insert into public.sns_party_balance_context values(pg_backend_pid(),p_org);
  receipt:=jsonb_build_object('id',audit_id,'date',p_date,'ref',batch_reference,'kind',p_kind,
    'mode',p_mode,'actor',actor,'createdAt',statement_timestamp(),'requestHash',request_hash,'changes','[]'::jsonb);
  for entry in select value from jsonb_array_elements(p_rows) loop
    if jsonb_typeof(entry->'due') is distinct from 'number' or jsonb_typeof(entry->'credit') is distinct from 'number' then
      raise exception 'SNS_BALANCE_INVALID' using errcode='22023';
    end if;
    source_due:=(entry->>'due')::numeric;
    source_credit:=(entry->>'credit')::numeric;
    if source_due<0 or source_credit<0 or source_due>=1e12 or source_credit>=1e12
      or round(source_due,2)<>source_due or round(source_credit,2)<>source_credit then
      raise exception 'SNS_BALANCE_INVALID' using errcode='22023';
    end if;
    item_id:=nullif(btrim(coalesce(entry->>'id','')),'');
    before_row:=null;
    if item_id is not null then
      select data into before_row from public.v2_records where org_id=p_org and kind=p_kind and local_id=item_id for update;
      if not found then raise exception 'SNS_BALANCE_ACCOUNT_NOT_FOUND' using errcode='22023'; end if;
    else
      if coalesce(entry->>'create','')<>'true' or p_mode='adjust' then
        raise exception 'SNS_BALANCE_ACCOUNT_NOT_FOUND' using errcode='22023';
      end if;
      party_name:=btrim(coalesce(entry->>'name',''));
      phone:=public.sns_balance_normalize_phone(entry->>'phone');
      if length(party_name) not between 2 and 150 or length(phone) not between 7 and 17
        or exists(select 1 from public.v2_records where org_id=p_org and kind=p_kind and
          (public.sns_balance_normalize_name(data->>'name')=public.sns_balance_normalize_name(party_name)
          or phone in (public.sns_balance_normalize_phone(data->>'phone'),public.sns_balance_normalize_phone(data->>'phone2')))) then
        raise exception 'SNS_BALANCE_AMBIGUOUS_ACCOUNT' using errcode='22023';
      end if;
      item_id:='balance-'||md5(p_kind||'|'||public.sns_balance_normalize_name(party_name)||'|'||phone);
    end if;
    if item_id=any(seen) then raise exception 'SNS_BALANCE_DUPLICATE_ACCOUNT' using errcode='22023'; end if;
    seen:=array_append(seen,item_id);
    current_balance:=round(coalesce((before_row->>'balance')::numeric,0),2);
    if before_row is not null and (jsonb_typeof(entry->'expected') is distinct from 'number'
      or current_balance<>(entry->>'expected')::numeric
      or coalesce(before_row#>>'{partyBalance,ref}','')<>coalesce(entry->>'expectedRef','')) then
      raise exception 'SNS_BALANCE_STALE' using errcode = 'P0001';
    end if;

    previous_net:=side*current_balance;
    before_due:=coalesce((before_row#>>'{partyBalance,due}')::numeric,greatest(previous_net,0));
    before_credit:=coalesce((before_row#>>'{partyBalance,credit}')::numeric,greatest(-previous_net,0));
    difference:=previous_net-(before_due-before_credit);
    before_due:=greatest(0,before_due+least(difference,0))+greatest(0,difference-before_credit);
    before_credit:=before_due-previous_net;
    if p_mode='opening' and (before_due<>0 or before_credit<>0 or before_row ? 'partyBalance' or before_row ? 'openingBalance'
      or exists(select 1 from public.v2_records where org_id=p_org and (
        (p_kind='customers' and data->>'customerId'=item_id) or (p_kind='suppliers' and data->>'supplierId'=item_id)))) then
      raise exception 'SNS_BALANCE_OPENING_EXISTS' using errcode='22023';
    end if;
    if p_mode='adjust' then
      difference:=source_due-source_credit;
      after_due:=greatest(0,before_due+least(difference,0))+greatest(0,difference-before_credit);
      after_credit:=after_due-(previous_net+difference);
    else
      after_due:=source_due;
      after_credit:=source_credit;
    end if;
    net:=after_due-after_credit;
    due_change:=after_due-before_due;
    credit_change:=before_credit-after_credit;
    if before_row is not null and after_due=before_due and after_credit=before_credit then
      replayed:=replayed+1;
      continue;
    end if;
    after_row:=coalesce(before_row,jsonb_build_object('id',item_id,'name',party_name,'phone',phone,'address','','points',0,'creditLimit',0))
      ||jsonb_build_object('balance',side*net,'partyBalance',jsonb_build_object('due',after_due,'credit',after_credit,'ref',batch_reference));
    if before_row is null then
      insert into public.v2_records(org_id,user_id,kind,local_id,data,updated_at)
      values(p_org,actor,p_kind,item_id,after_row,now());
      inserted:=inserted+1;
    else
      update public.v2_records set data=after_row,updated_at=now() where org_id=p_org and kind=p_kind and local_id=item_id;
      changed:=changed+1;
    end if;
    receipt:=jsonb_set(receipt,'{changes}',(receipt->'changes')||jsonb_build_array(jsonb_build_object(
      'id',item_id,'before',before_row,'after',after_row,'sourceDue',source_due,'sourceCredit',source_credit,
      'lines',(
        select coalesce(jsonb_agg(line order by side_order,line_order),'[]'::jsonb)
        from (values (due_change,1),(credit_change,2)) changes(amount,side_order)
        cross join lateral (values
          (1,jsonb_build_object('code',control,'debit',greatest(amount,0),'credit',greatest(-amount,0))),
          (2,jsonb_build_object('code',counterpart,'debit',greatest(-amount,0),'credit',greatest(amount,0)))
        ) lines(line_order,line)
        where amount<>0
      ))));
  end loop;
  insert into public.v2_records(org_id,user_id,kind,local_id,data,updated_at)
  values(p_org,actor,'partyBalanceHistory',audit_id,receipt,now());
  delete from public.sns_party_balance_context where backend_pid=pg_backend_pid();
  return jsonb_build_object('updated',changed,'added',inserted,'skipped',replayed,'replayed',false);
end;
$$;

revoke all on function public.sns_guard_party_balance_records(), public.sns_balance_normalize_name(text),
  public.sns_balance_normalize_phone(text) from public, anon, authenticated;
revoke all on function public.sns_can_manage_party_balances(uuid),public.sns_grant_party_balance_editor(uuid,uuid,boolean),
  public.sns_apply_party_balances(uuid,text,date,text,text,text,jsonb) from public, anon, authenticated;
grant execute on function public.sns_can_manage_party_balances(uuid),public.sns_grant_party_balance_editor(uuid,uuid,boolean),
  public.sns_apply_party_balances(uuid,text,date,text,text,text,jsonb) to authenticated;
-- Preserve the deployed sync implementation and verify ordinary staff balance
-- changes against the documents in the same atomic batch.
do $$
begin
  if to_regprocedure('public.sns_apply_changes_checked_base_r28(uuid,jsonb,jsonb,jsonb,jsonb,uuid)') is null then
    alter function public.sns_apply_changes_checked(uuid,jsonb,jsonb,jsonb,jsonb,uuid)
      rename to sns_apply_changes_checked_base_r28;
  end if;
end;
$$;
revoke all on function public.sns_apply_changes_checked_base_r28(uuid,jsonb,jsonb,jsonb,jsonb,uuid)
  from public, anon, authenticated;

create or replace function public.sns_apply_changes_checked(
  p_org uuid,p_upserts jsonb,p_deletes jsonb,p_settings jsonb,p_settings_base jsonb,p_batch uuid
)
returns table(out_id uuid,out_kind text,out_local_id text)
language plpgsql security definer set search_path=''
as $$
begin
  if not exists(select 1 from public.org_members where org_id=p_org and user_id=auth.uid()) then
    raise exception 'SNS_SYNC_FORBIDDEN' using errcode='42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_org::text,0));
  if not public.sns_can_manage_party_balances(p_org) and not exists(
    select 1 from public.sns_sync_batches where org_id=p_org and id=p_batch
  ) and exists(
    with changes as (
      select e->>'kind' as kind,e->>'local_id' as id,nullif(e->'base','null'::jsonb) as before_row,e->'data' as after_row
      from jsonb_array_elements(p_upserts) e
      union all
      select e->>'kind',e#>>'{base,id}',e->'base',null::jsonb from jsonb_array_elements(p_deletes) e
    ), balance_changes as (
      select kind,id,
        round(coalesce((after_row->>'balance')::numeric,0)-coalesce((before_row->>'balance')::numeric,0),2) as amount
      from changes where kind in ('customers','suppliers')
    ), document_versions as (
      select c.kind,document.value,document.direction
      from changes c cross join lateral (values(c.before_row,-1),(c.after_row,1)) document(value,direction)
      where c.kind in ('sales','purchases','cash') and document.value is not null
    ), effects as (
      select case when kind='sales' or value->>'cashPurpose'='customerReceipt' then 'customers' else 'suppliers' end as kind,
        case when kind='sales' then value->>'customerId' when kind='purchases' then value->>'supplierId'
             else value->>'ref' end as party_id,
        direction*case
          when kind in ('sales','purchases') and coalesce(value->>'voided','false')<>'true'
            then coalesce((value->>'dueAmount')::numeric,0)
          when kind='cash' and (
            (value->>'cashPurpose'='customerReceipt' and value->>'type'='in')
            or (value->>'cashPurpose'='supplierPayment' and value->>'type'='out')
          ) then -coalesce((value->>'amount')::numeric,0)
          else 0 end as amount
      from document_versions
    )
    select 1 from balance_changes b where b.amount<>0 and b.amount is distinct from (
      select round(coalesce(sum(e.amount),0),2) from effects e where e.kind=b.kind and e.party_id=b.id
    )
  ) then
    raise exception 'SNS_BALANCE_MOVEMENT_REQUIRED' using errcode='42501';
  end if;
  return query select * from public.sns_apply_changes_checked_base_r28(p_org,p_upserts,p_deletes,p_settings,p_settings_base,p_batch);
end;
$$;
revoke all on function public.sns_apply_changes_checked(uuid,jsonb,jsonb,jsonb,jsonb,uuid) from public,anon,authenticated;
grant execute on function public.sns_apply_changes_checked(uuid,jsonb,jsonb,jsonb,jsonb,uuid) to authenticated;

-- Financial adjustment history is visible to the same organization’s bookkeepers.
drop policy if exists sns_party_balance_history_read on public.v2_records;
create policy sns_party_balance_history_read on public.v2_records as restrictive for select to authenticated
using (kind<>'partyBalanceHistory' or exists (
  select 1 from public.org_members m where m.org_id=v2_records.org_id
    and m.user_id=auth.uid() and m.role in ('manager','accountant') and m.branch_id is null
));

commit;
