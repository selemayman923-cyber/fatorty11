begin;

create or replace function public.sns_supplier_document_key(value text)
returns text language sql immutable set search_path='' as $$
  select lower(regexp_replace(translate(coalesce(value,''),
    '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹','01234567890123456789'),'[[:space:]]+','','g'));
$$;

create index if not exists sns_supplier_document_lookup
  on public.v2_records(org_id,(data->>'supplierId'),public.sns_supplier_document_key(data->>'invoiceRef'))
  where kind='purchases' and coalesce(data->'voided','null'::jsonb) in ('null','false');

create table if not exists public.sns_count_drafts(
  org_id uuid not null references public.orgs(id) on delete cascade, branch_id text not null,
  version uuid not null, counts jsonb not null, saved_by uuid not null, saved_at timestamptz not null default now(),
  primary key(org_id,branch_id)
);
alter table public.sns_count_drafts enable row level security;
revoke all on public.sns_count_drafts from public,anon,authenticated;

create or replace function public.sns_count_draft(
  p_org uuid,p_branch text,p_action text,p_version uuid default null,p_counts jsonb default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=auth.uid();
  draft public.sns_count_drafts%rowtype;
begin
  if not exists(select 1 from public.org_members where org_id=p_org and user_id=actor and
     (role='manager' or (role='stockkeeper' and branch_id=p_branch))) then
    raise exception 'SNS_DRAFT_FORBIDDEN' using errcode='42501';
  end if;
  if not exists(select 1 from public.v2_records where org_id=p_org and kind='branches' and local_id=p_branch) then
    raise exception 'SNS_DRAFT_INVALID';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_org::text,0));
  select * into draft from public.sns_count_drafts where org_id=p_org and branch_id=p_branch;
  if p_action='load' then
    if not found then return null; end if;
    return to_jsonb(draft)-'saved_by'-'org_id';
  end if;
  if p_action='finish' then
    if not exists(select 1 from public.org_members where org_id=p_org and user_id=actor and role='manager')
      then raise exception 'SNS_DRAFT_FORBIDDEN' using errcode='42501'; end if;
    if draft.version is null or draft.version is distinct from p_version or exists(
      select 1 from jsonb_each(draft.counts) item
      left join public.v2_records product on product.org_id=p_org and product.kind='products' and product.local_id=item.key
      where product.id is null or coalesce((product.data->'bq'->>p_branch)::numeric,0) is distinct from item.value::numeric
    ) then raise exception 'SNS_DRAFT_STALE' using errcode = 'P0001'; end if;
    delete from public.sns_count_drafts where org_id=p_org and branch_id=p_branch;
    return jsonb_build_object('finished',true);
  end if;
  if p_action is distinct from 'save' or jsonb_typeof(p_counts) is distinct from 'object' then
    raise exception 'SNS_DRAFT_INVALID';
  end if;
  if draft.version is distinct from p_version then raise exception 'SNS_DRAFT_STALE' using errcode = 'P0001'; end if;
  if p_counts='{}'::jsonb or octet_length(p_counts::text)>120000 or exists (
    select 1 from jsonb_each(p_counts) item
     where case when jsonb_typeof(item.value)<>'number' then true
       else (item.value::numeric<0 or item.value::numeric>1000000000 or item.value::numeric<>round(item.value::numeric,6)) end
       or not exists (select 1 from public.v2_records where org_id=p_org and kind='products' and local_id=item.key)
  ) then raise exception 'SNS_DRAFT_INVALID'; end if;
  insert into public.sns_count_drafts(org_id,branch_id,version,counts,saved_by)
    values(p_org,p_branch,gen_random_uuid(),p_counts,actor)
    on conflict(org_id,branch_id) do update set version=excluded.version,counts=excluded.counts,
      saved_by=excluded.saved_by,saved_at=now()
    returning * into draft;
  return to_jsonb(draft)-'saved_by'-'org_id';
end;
$$;
revoke all on function public.sns_count_draft(uuid,text,text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.sns_count_draft(uuid,text,text,uuid,jsonb) to authenticated;

create table if not exists public.sns_warehouse_shipments(
  org_id uuid not null,request_id uuid not null,
  sent numeric not null check(sent>0),received numeric not null default 0,returned numeric not null default 0,
  shipped_at timestamptz not null default now(),
  primary key(org_id,request_id),
  foreign key(org_id,request_id) references public.sns_warehouse_requests(org_id,id) on delete cascade,
  check(received>=0 and returned>=0 and received+returned<=sent)
);
create table if not exists public.sns_shipment_operations(
  org_id uuid not null,request_id uuid not null,operation_id uuid not null,
  action text not null,amount numeric not null,
  primary key(org_id,operation_id),
  foreign key(org_id,request_id) references public.sns_warehouse_shipments(org_id,request_id) on delete cascade
);
alter table public.sns_warehouse_shipments enable row level security;
alter table public.sns_shipment_operations enable row level security;
revoke all on public.sns_warehouse_shipments,public.sns_shipment_operations from public,anon,authenticated;

create or replace function public.sns_r62_record_guard() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  supplier text;
  document_key text;
  old_balance jsonb:='{}';
  new_balance jsonb:='{}';
  draft public.sns_count_drafts%rowtype;
begin
  if tg_op in ('UPDATE','DELETE') and old.kind='products' and jsonb_typeof(old.data->'bq')='object' then
    old_balance:=old.data->'bq';
  end if;
  if tg_op in ('UPDATE','INSERT') and new.kind='products' and jsonb_typeof(new.data->'bq')='object' then
    new_balance:=new.data->'bq';
  end if;
  if exists(select 1 from jsonb_object_keys(old_balance||new_balance) key where left(key,14)='__sns_transit_'
    and key is distinct from current_setting('sns.transit_bucket',true)
    and old_balance->key is distinct from new_balance->key) then raise exception 'SNS_TRANSIT_STOCK'; end if;
  if tg_op='DELETE' then return old; end if;
  if new.org_id is null then return new; end if;
  if new.kind='purchases' and coalesce(new.data->'voided','null'::jsonb) in ('null','false') then
    supplier:=new.data->>'supplierId';
    document_key:=public.sns_supplier_document_key(new.data->>'invoiceRef');
    if coalesce(supplier,'')<>'' and document_key<>'' and
       (tg_op='INSERT' or old.data->>'supplierId' is distinct from supplier
                     or public.sns_supplier_document_key(old.data->>'invoiceRef') is distinct from document_key
                     or coalesce(old.data->'voided','null'::jsonb) not in ('null','false')) then
      perform pg_advisory_xact_lock(hashtextextended(new.org_id::text,0));
      if exists(select 1 from public.v2_records where org_id=new.org_id and kind='purchases' and id<>new.id
        and data->>'supplierId'=supplier and public.sns_supplier_document_key(data->>'invoiceRef')=document_key
        and coalesce(data->'voided','null'::jsonb) in ('null','false')) then
        raise exception 'SNS_SUPPLIER_INVOICE_DUPLICATE' using errcode='23505';
      end if;
    end if;
  elsif new.kind='stockTakes' and new.data ? 'sharedDraftVersion' and tg_op='INSERT' then
    perform pg_advisory_xact_lock(hashtextextended(new.org_id::text,0));
    if not exists(select 1 from public.org_members where org_id=new.org_id and user_id=auth.uid() and role='manager') then
      raise exception 'SNS_DRAFT_FORBIDDEN' using errcode='42501';
    end if;
    select * into draft from public.sns_count_drafts where org_id=new.org_id and branch_id=new.data->>'branch';
    if not found or draft.version::text is distinct from new.data->>'sharedDraftVersion' or
      exists(select 1 from jsonb_array_elements(new.data->'items') item
        where draft.counts->(item->>'pid') is distinct from item->'actual') then
      raise exception 'SNS_DRAFT_STALE' using errcode = 'P0001';
    end if;
    delete from public.sns_count_drafts where org_id=new.org_id and branch_id=draft.branch_id;
  end if;
  return new;
end;
$$;
revoke all on function public.sns_r62_record_guard() from public,anon,authenticated;
drop trigger if exists sns_r62_record_guard on public.v2_records;
create trigger sns_r62_record_guard before insert or update or delete on public.v2_records
for each row execute function public.sns_r62_record_guard();

create or replace function public.sns_r62_request_guard() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if exists(select 1 from public.sns_warehouse_shipments shipment where shipment.org_id=old.org_id
    and shipment.request_id=old.id and shipment.received+shipment.returned<shipment.sent) then
    raise exception 'SNS_TRANSIT_STATE';
  end if;
  return new;
end;
$$;
revoke all on function public.sns_r62_request_guard() from public,anon,authenticated;
drop trigger if exists sns_r62_request_guard on public.sns_warehouse_requests;
create trigger sns_r62_request_guard before update of status on public.sns_warehouse_requests
for each row when(old.status is distinct from new.status) execute function public.sns_r62_request_guard();

create or replace function public.sns_warehouse_transit(
  p_org uuid,p_request uuid,p_action text,p_operation uuid default null,p_quantity numeric default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=auth.uid();
  member_role text;
  member_branch text;
  request public.sns_warehouse_requests%rowtype;
  shipment public.sns_warehouse_shipments%rowtype;
  previous_attempt public.sns_shipment_operations%rowtype;
  bucket text;
  stock jsonb;
  quantities jsonb;
  source_site text;
  target_site text;
  source_balance numeric;
  target_balance numeric;
  amount numeric;
  reserved numeric;
  ref text;
  document_date text:=(now() at time zone 'Africa/Cairo')::date::text;
  movement_note text;
  movement jsonb;
begin
  select role,branch_id into member_role,member_branch
  from public.org_members where org_id=p_org and user_id=actor;
  if member_role is null or member_role not in ('manager','stockkeeper','cashier') then
    raise exception 'SNS_REQUEST_FORBIDDEN' using errcode='42501';
  end if;
  if p_action='list' then
    return (select coalesce(jsonb_object_agg(s.request_id,
      jsonb_build_object('sent',s.sent,'received',s.received,'returned',s.returned,
        'remaining',s.sent-s.received-s.returned,'shipped_at',s.shipped_at)),'{}')
      from public.sns_warehouse_shipments s
      join public.sns_warehouse_requests r on r.org_id=s.org_id and r.id=s.request_id
      where s.org_id=p_org and (member_role='manager' or r.requested_by=actor or
        (member_role='stockkeeper' and member_branch=r.source_branch)));
  end if;
  if member_role<>'manager' then raise exception 'SNS_REQUEST_FORBIDDEN' using errcode='42501'; end if;
  if p_operation is null or p_request is null or p_action not in ('ship','receive','return') then
    raise exception 'SNS_TRANSIT_INVALID';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_org::text,0));
  select * into request from public.sns_warehouse_requests where org_id=p_org and id=p_request;
  if not found then raise exception 'SNS_REQUEST_FORBIDDEN' using errcode='42501'; end if;
  select * into shipment from public.sns_warehouse_shipments where org_id=p_org and request_id=p_request;
  amount:=case when p_action='ship' then request.quantity else p_quantity end;
  select * into previous_attempt from public.sns_shipment_operations where org_id=p_org and operation_id=p_operation;
  if found then
    if previous_attempt.request_id=p_request and previous_attempt.action=p_action and previous_attempt.amount=amount
      then return to_jsonb(shipment)-'org_id'; end if;
    raise exception 'SNS_TRANSIT_INVALID';
  end if;
  if not exists(select 1 from public.subscriptions where org_id=p_org and expires_at>now()
    and status::text not in ('suspended','expired','cancelled','canceled')) then raise exception 'SUB_EXPIRED'; end if;
  if coalesce((select data#>>'{settings,lockBefore}' from public.v2_settings where org_id=p_org),'')>=document_date
    then raise exception 'SNS_ACCOUNTING_PERIOD_LOCKED'; end if;
  if request.status<>'ready' or amount is null or not(amount>0 and amount<=1000000000) or amount<>round(amount,6)
    or (p_action='ship' and shipment.request_id is not null)
    or (p_action<>'ship' and (shipment.request_id is null or amount>shipment.sent-shipment.received-shipment.returned))
    then raise exception 'SNS_TRANSIT_STATE'; end if;
  if (select count(*) from public.v2_records where org_id=p_org and kind='branches'
    and local_id in(request.source_branch,request.target_branch))<>2 then raise exception 'SNS_TRANSIT_INVALID'; end if;
  select data into stock from public.v2_records where org_id=p_org and kind='products' and local_id=request.product_id;
  if not found or jsonb_typeof(stock->'bq') is distinct from 'object' or stock->>'itemType' in ('menu','service')
    or stock->'trackBatch'='true'::jsonb or stock->'trackSerial'='true'::jsonb
    or (case when jsonb_typeof(stock->'components')='array' then jsonb_array_length(stock->'components') else 0 end)>0
    or (nullif(stock#>>'{upholstery,kind}','') is null and amount<>round(amount,3))
    or ((stock->'boxStock'='true'::jsonb or stock#>>'{upholstery,kind}' in ('foamPiece','mattress','pillow')
      or (coalesce(stock->'byWeight','false')='false'::jsonb and nullif(stock#>>'{upholstery,kind}','') is null
        and lower(coalesce(stock->>'unit','قطعة')) in ('قطعة','قطع','قطعه','عدد','pc','pcs','piece','pieces')))
      and amount<>trunc(amount))
    then raise exception 'SNS_TRANSIT_INVALID'; end if;
  bucket:='__sns_transit_'||p_request;
  source_site:=case when p_action='ship' then request.source_branch else bucket end;
  target_site:=case p_action when 'ship' then bucket when 'return' then request.source_branch else request.target_branch end;
  quantities:=stock->'bq';
  source_balance:=coalesce((quantities->>source_site)::numeric,0);
  target_balance:=coalesce((quantities->>target_site)::numeric,0);
  if p_action='ship' then
    select coalesce(sum((line->>'qty')::numeric),0) into reserved
    from public.v2_records h cross join lateral jsonb_array_elements(h.data->'stock') line
    where h.org_id=p_org and h.kind='heldSales' and h.data->>'type'='stockHold'
      and h.data->>'status'='active' and h.data->>'branch'=source_site
      and (h.data->>'expiresAt')::timestamptz>statement_timestamp() and line->>'pid'=request.product_id;
    if target_balance<>0 or least(source_balance,coalesce((stock->>'qty')::numeric,0))-reserved<amount
      then raise exception 'SNS_TRANSIT_STOCK'; end if;
  elsif source_balance<>shipment.sent-shipment.received-shipment.returned then
    raise exception 'SNS_TRANSIT_STOCK';
  end if;
  if source_balance<amount or target_balance<0 then raise exception 'SNS_TRANSIT_STOCK'; end if;
  quantities:=quantities||jsonb_build_object(source_site,source_balance-amount,target_site,target_balance+amount);
  if source_site=bucket and source_balance=amount then quantities:=quantities-bucket; end if;
  ref:='SHIP-'||p_operation;
  movement_note:=case p_action when 'ship' then 'شحن من المخزن' when 'receive' then 'استلام شحنة' else 'عودة شحنة لمخزن الإرسال' end;
  movement:=jsonb_build_object('date',document_date,'pid',request.product_id,'name',stock->>'name','kind','transfer',
    'balance',stock->'qty','ref',ref,'note',movement_note);
  perform set_config('sns.transit_bucket',bucket,true);
  perform public.sns_apply_changes_checked(p_org,jsonb_build_array(
    jsonb_build_object('kind','products','local_id',request.product_id,'base',stock,'data',stock||jsonb_build_object('bq',quantities)),
    jsonb_build_object('kind','stockMoves','local_id',ref||'-out','base',null,
      'data',movement||jsonb_build_object('id',ref||'-out','branch',source_site,'delta',-amount,'branchBalance',source_balance-amount)),
    jsonb_build_object('kind','stockMoves','local_id',ref||'-in','base',null,
      'data',movement||jsonb_build_object('id',ref||'-in','branch',target_site,'delta',amount,'branchBalance',target_balance+amount)),
    jsonb_build_object('kind','transfers','local_id',ref,'base',null,'data',jsonb_build_object('id',ref,'ref',ref,'date',document_date,
      'ts',now(),'from',source_site,'to',target_site,'note',movement_note,'user',actor,'requestId',p_request,'shipmentAction',p_action,
      'items',jsonb_build_array(jsonb_build_object('pid',request.product_id,'name',stock->>'name','qty',amount))))
  ),'[]',null,null,p_operation);
  perform set_config('sns.transit_bucket','',true);
  if p_action='ship' then
    insert into public.sns_warehouse_shipments(org_id,request_id,sent) values(p_org,p_request,amount) returning * into shipment;
  else
    update public.sns_warehouse_shipments set
      received=received+case when p_action='receive' then amount else 0 end,
      returned=returned+case when p_action='return' then amount else 0 end
      where org_id=p_org and request_id=p_request returning * into shipment;
  end if;
  insert into public.sns_shipment_operations values(p_org,p_request,p_operation,p_action,amount);
  update public.sns_warehouse_requests set updated_at=now(),
    status=case when shipment.sent>shipment.received+shipment.returned then 'ready'
      when shipment.received>0 then 'received' else 'cancelled' end,
    events=events||jsonb_build_array(jsonb_build_object('at',now(),'by',actor,'action',p_action,'amount',amount,'ref',ref))
    where org_id=p_org and id=p_request;
  return to_jsonb(shipment)-'org_id';
end;
$$;
revoke all on function public.sns_warehouse_transit(uuid,uuid,text,uuid,numeric) from public,anon,authenticated;
grant execute on function public.sns_warehouse_transit(uuid,uuid,text,uuid,numeric) to authenticated;
commit;
