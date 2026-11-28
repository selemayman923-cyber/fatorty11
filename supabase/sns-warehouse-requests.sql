begin;

create table if not exists public.sns_warehouse_requests (
  org_id uuid not null references public.orgs(id) on delete cascade,
  id uuid not null,
  requested_by uuid not null,
  source_branch text not null,
  target_branch text not null,
  product_id text not null,
  quantity numeric(18,6) not null check (quantity > 0),
  status text not null default 'pending' check (status in ('pending','approved','ready','received','cancelled')),
  invoice_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  events jsonb not null default '[]',
  primary key (org_id,id),
  check (source_branch <> target_branch)
);
alter table public.sns_warehouse_requests enable row level security;
revoke all on public.sns_warehouse_requests from public, anon, authenticated;
create index if not exists sns_warehouse_requests_recent on public.sns_warehouse_requests(org_id,updated_at desc);

create or replace function public.sns_warehouse_request(
  p_org uuid, p_request uuid, p_action text, p_source text default null,
  p_target text default null, p_product text default null,
  p_quantity numeric default null, p_invoice text default null
)
returns jsonb
language plpgsql security definer set search_path=''
as $$
declare
  actor uuid := auth.uid();
  member_role text;
  member_branch text;
  request_row public.sns_warehouse_requests%rowtype;
  next_status text;
  stock jsonb;
  warehouse_stock jsonb;
  stock_next jsonb;
  source_qty numeric;
  target_qty numeric;
  held_qty numeric;
  transfer_ref text;
  date_text text := (now() at time zone 'Africa/Cairo')::date::text;
  move jsonb;
  source_move jsonb;
  target_move jsonb;
  transfer jsonb;
begin
  select role,branch_id into member_role,member_branch
  from public.org_members where org_id=p_org and user_id=actor;
  if member_role is null or member_role not in ('manager','stockkeeper','cashier') then
    raise exception 'SNS_REQUEST_FORBIDDEN' using errcode='42501';
  end if;
  if p_action='list' then
    return (select coalesce(jsonb_agg(to_jsonb(r)-'events'-'requested_by'-'org_id' order by r.updated_at desc),'[]')
      from (select * from public.sns_warehouse_requests where org_id=p_org and (p_invoice is null or invoice_id=p_invoice) and (
        member_role='manager' or requested_by=actor or (member_role='stockkeeper' and member_branch=source_branch)
      ) order by (status in ('pending','approved','ready')) desc,updated_at desc limit 100) r);
  end if;
  if p_request is null or p_action is null then raise exception 'SNS_REQUEST_INVALID'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_org::text,0));
  if not exists (select 1 from public.subscriptions where org_id=p_org and expires_at>now()
      and status::text not in ('suspended','expired','cancelled','canceled')) then
    raise exception 'SUB_EXPIRED';
  end if;
  select * into request_row from public.sns_warehouse_requests where org_id=p_org and id=p_request;
  if p_action='create' then
    if found then
      if request_row.requested_by=actor and request_row.source_branch=p_source and request_row.target_branch=p_target
        and request_row.product_id=p_product and request_row.quantity=p_quantity
        and request_row.invoice_id is not distinct from p_invoice then
        return jsonb_build_object('id',p_request,'status',request_row.status);
      end if;
      raise exception 'SNS_REQUEST_FORBIDDEN' using errcode='42501';
    end if;
    if member_role<>'manager' and member_branch is distinct from p_target then
      raise exception 'SNS_REQUEST_FORBIDDEN' using errcode='42501';
    end if;
    if p_source is null or p_target is null or p_source=p_target or p_quantity is null
      or p_quantity<=0 or p_quantity>1000000000 or p_quantity<>round(p_quantity,6)
      or (select count(*) from public.v2_records where org_id=p_org and kind='branches' and local_id in (p_source,p_target))<>2 then
      raise exception 'SNS_REQUEST_INVALID';
    end if;
    select data into stock from public.v2_records where org_id=p_org and kind='products' and local_id=p_product;
    if not found or jsonb_typeof(stock->'bq') is distinct from 'object'
      or stock->>'itemType'='menu'
      or (case when jsonb_typeof(stock->'components')='array' then jsonb_array_length(stock->'components') else 0 end)>0
      or ((coalesce(stock->>'boxStock','false')='true' or stock#>>'{upholstery,kind}' in ('foamPiece','mattress','pillow'))
        and p_quantity<>trunc(p_quantity))
      or (nullif(stock#>>'{upholstery,kind}','') is null and p_quantity<>round(p_quantity,3)) then
      raise exception 'SNS_REQUEST_INVALID';
    end if;
    if p_invoice is not null and not exists (select 1 from public.v2_records where org_id=p_org and kind='sales'
        and local_id=p_invoice and data->>'branch'=p_target
        and (data->'voided' is null or data->'voided' in ('null','false'))
        and exists (select 1 from jsonb_array_elements(data->'items') line where line->>'pid'=p_product)) then
      raise exception 'SNS_REQUEST_INVALID';
    end if;
    insert into public.sns_warehouse_requests(org_id,id,requested_by,source_branch,target_branch,product_id,quantity,invoice_id,events)
    values(p_org,p_request,actor,p_source,p_target,p_product,p_quantity,p_invoice,
      jsonb_build_array(jsonb_build_object('at',now(),'by',actor,'status','pending')));
    return jsonb_build_object('id',p_request,'status','pending');
  end if;

  if not found then raise exception 'SNS_REQUEST_FORBIDDEN' using errcode='42501'; end if;
  if not (
    (p_action in ('approve','receive') and member_role='manager')
    or (p_action='prepare' and (member_role='manager' or (member_role='stockkeeper' and member_branch=request_row.source_branch)))
    or (p_action='cancel' and (member_role='manager' or request_row.requested_by=actor))
  ) then raise exception 'SNS_REQUEST_FORBIDDEN' using errcode='42501'; end if;

  next_status := case p_action when 'approve' then 'approved' when 'prepare' then 'ready'
    when 'receive' then 'received' when 'cancel' then 'cancelled' end;
  if next_status=request_row.status then
    return jsonb_build_object('id',p_request,'status',next_status);
  end if;
  if not (
    (p_action='approve' and request_row.status='pending')
    or (p_action='prepare' and request_row.status='approved')
    or (p_action='receive' and request_row.status='ready')
    or (p_action='cancel' and (request_row.status='pending' or (member_role='manager' and request_row.status in ('approved','ready'))))
  ) then raise exception 'SNS_REQUEST_STATE'; end if;

  if p_action='receive' then
    select data into stock from public.v2_records where org_id=p_org and kind='products' and local_id=request_row.product_id;
    if not found or jsonb_typeof(stock->'bq') is distinct from 'object' then raise exception 'SNS_REQUEST_STOCK'; end if;
    if (select count(*) from public.v2_records where org_id=p_org and kind='branches'
        and local_id in (request_row.source_branch,request_row.target_branch))<>2 then
      raise exception 'SNS_REQUEST_INVALID';
    end if;
    warehouse_stock := stock->'bq';
    source_qty := coalesce((warehouse_stock->>request_row.source_branch)::numeric,0);
    target_qty := coalesce((warehouse_stock->>request_row.target_branch)::numeric,0);
    select coalesce(sum((line->>'qty')::numeric),0) into held_qty
    from public.v2_records h cross join lateral jsonb_array_elements(h.data->'stock') line
    where h.org_id=p_org and h.kind='heldSales' and h.data->>'type'='stockHold'
      and h.data->>'status'='active' and h.data->>'branch'=request_row.source_branch
      and (h.data->>'expiresAt')::timestamptz>statement_timestamp()
      and line->>'pid'=request_row.product_id;
    if source_qty-held_qty<request_row.quantity or target_qty<0
      or coalesce((stock->>'qty')::numeric,0)<request_row.quantity
      or ((coalesce(stock->>'boxStock','false')='true' or stock#>>'{upholstery,kind}' in ('foamPiece','mattress','pillow'))
        and request_row.quantity<>trunc(request_row.quantity))
      or stock->>'itemType'='menu'
      or (case when jsonb_typeof(stock->'components')='array' then jsonb_array_length(stock->'components') else 0 end)>0 then
      raise exception 'SNS_REQUEST_STOCK';
    end if;
    stock_next := jsonb_set(stock,'{bq}',warehouse_stock || jsonb_build_object(
      request_row.source_branch,source_qty-request_row.quantity,
      request_row.target_branch,target_qty+request_row.quantity));
    transfer_ref := 'TRF-' || p_request::text;
    move := jsonb_build_object('date',date_text,'pid',request_row.product_id,'name',stock->>'name',
      'kind','transfer','balance',stock->'qty','ref',transfer_ref,'note','طلب تحويل مخزون');
    source_move := move || jsonb_build_object('id',transfer_ref||'-out','delta',-request_row.quantity,'branch',request_row.source_branch);
    target_move := move || jsonb_build_object('id',transfer_ref||'-in','delta',request_row.quantity,'branch',request_row.target_branch);
    transfer := jsonb_build_object('id',transfer_ref,'ref',transfer_ref,'date',date_text,'ts',now(),
      'from',request_row.source_branch,'to',request_row.target_branch,'requestId',p_request,'invoiceId',request_row.invoice_id,
      'items',jsonb_build_array(jsonb_build_object('pid',request_row.product_id,'name',stock->>'name','qty',request_row.quantity)));
    perform public.sns_apply_changes_checked(p_org,jsonb_build_array(
      jsonb_build_object('kind','products','local_id',request_row.product_id,'base',stock,'data',stock_next),
      jsonb_build_object('kind','stockMoves','local_id',source_move->>'id','base',null,'data',source_move),
      jsonb_build_object('kind','stockMoves','local_id',target_move->>'id','base',null,'data',target_move),
      jsonb_build_object('kind','transfers','local_id',transfer_ref,'base',null,'data',transfer)
    ),'[]',null,null,p_request);
  end if;

  update public.sns_warehouse_requests
  set status=next_status,updated_at=now(),
    events=events||jsonb_build_array(jsonb_build_object('at',now(),'by',actor,'status',next_status))
  where org_id=p_org and id=p_request;
  return jsonb_build_object('id',p_request,'status',next_status);
end;
$$;
revoke all on function public.sns_warehouse_request(uuid,uuid,text,text,text,text,numeric,text) from public,anon;
grant execute on function public.sns_warehouse_request(uuid,uuid,text,text,text,text,numeric,text) to authenticated;
commit;
