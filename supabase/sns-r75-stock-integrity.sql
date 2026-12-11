-- Additive guards. Does not replace checked sync or the r28/r72 functions.
begin;
do $$ begin
 if to_regprocedure('public.sns_apply_changes_checked(uuid,jsonb,jsonb,jsonb,jsonb,uuid)') is null
 or not exists(select from pg_trigger where tgrelid=to_regclass('public.v2_records') and tgname='sns_guard_locked_accounting_record' and tgenabled in ('O','A'))
 or not exists(select from pg_trigger where tgrelid=to_regclass('public.v2_records') and tgname='sns_stock_holds_guard' and tgenabled in ('O','A')) then raise exception 'SNS_R75_PREREQUISITES_MISSING'; end if;
end; $$;
create or replace function public.sns_stock_events_ready() returns integer language sql stable set search_path='' as $$ select 75; $$;
revoke all on function public.sns_stock_events_ready() from public,anon;
grant execute on function public.sns_stock_events_ready() to authenticated;

create or replace function public.sns_r75_stock_context() returns trigger language plpgsql security definer set search_path='' as $$
declare before_rows jsonb:=coalesce(nullif(current_setting('sns.r75_stock_before',true),''),'{}')::jsonb;
  fresh jsonb:=coalesce(nullif(current_setting('sns.r75_stock_fresh',true),''),'{}')::jsonb;
begin
 if tg_op='UPDATE' and old.kind='products' then
  if not before_rows ? old.local_id then
   perform set_config('sns.r75_stock_before',jsonb_set(before_rows,array[old.local_id],old.data,true)::text,true);
  end if;
 elsif tg_op='INSERT' and new.kind in ('stockMoves','waste','audit') then
  perform set_config('sns.r75_stock_fresh',jsonb_set(fresh,array[new.kind],coalesce(fresh->new.kind,'[]')||to_jsonb(new.id::text),true)::text,true);
 end if;
 return new;
end;
$$;
revoke all on function public.sns_r75_stock_context() from public,anon,authenticated;
drop trigger if exists sns_r75_before_product on public.v2_records;
create trigger sns_r75_before_product before update on public.v2_records for each row when(old.kind='products') execute function public.sns_r75_stock_context();
drop trigger if exists sns_r75_fresh_record on public.v2_records;
create trigger sns_r75_fresh_record after insert on public.v2_records for each row when(new.kind in ('stockMoves','waste','audit')) execute function public.sns_r75_stock_context();

create or replace function public.sns_r75_stock_boundary() returns trigger language plpgsql security definer set search_path='' as $$
declare entry record; previous jsonb:='{}'; linked boolean; check_requests boolean:=false; member_branch text; member_role text; transit text:=coalesce(current_setting('sns.transit_bucket',true),'');
begin
 if tg_op='DELETE' and old.kind='branches' then
  perform pg_advisory_xact_lock(hashtextextended(old.org_id::text,0));
  if exists(select from public.org_members where org_id=old.org_id and branch_id=old.local_id) then raise exception 'SNS_WAREHOUSE_MEMBERS_LINKED'; end if;
  if exists(select from public.v2_records r where r.org_id=old.org_id and r.id<>old.id and (
    r.data->>'branch'=old.local_id or r.data->>'from'=old.local_id or r.data->>'to'=old.local_id
    or (r.kind='products' and coalesce((r.data->'bq'->>old.local_id)::numeric,0)<>0)
    or exists(select from jsonb_array_elements(case when jsonb_typeof(r.data->'items')='array' then r.data->'items' else '[]' end) item where item->'receivedByWarehouse' ? old.local_id)
  )) then raise exception 'SNS_WAREHOUSE_LINKED'; end if;
  if to_regclass('public.sns_warehouse_requests') is not null then
   execute 'select exists(select from public.sns_warehouse_requests where org_id=$1 and (source_branch=$2 or target_branch=$2))' into check_requests using old.org_id,old.local_id;
   if check_requests then raise exception 'SNS_WAREHOUSE_LINKED'; end if;
  end if;
  return old;
 end if;
 if tg_op='DELETE' or new.kind<>'products' or auth.uid() is null then return coalesce(new,old); end if;
 if tg_op='UPDATE' then previous:=old.data; end if;
 select role,branch_id into member_role,member_branch from public.org_members where org_id=new.org_id and user_id=auth.uid();
 if member_role='stockkeeper' and member_branch is not null and (coalesce(new.data->'bq','{}')-member_branch-transit) is distinct from (coalesce(previous->'bq','{}')-member_branch-transit) then raise exception 'SNS_STOCK_FORBIDDEN_BRANCH'; end if;
 if new.data ? 'qty' and (jsonb_typeof(new.data->'qty') is distinct from 'number' or (new.data->>'qty')::numeric<0) then raise exception 'SNS_STOCK_NEGATIVE_OR_INVALID'; end if;
 if jsonb_typeof(new.data->'bq')='object' then
  for entry in select key,value from jsonb_each(new.data->'bq') loop
   if jsonb_typeof(entry.value)<>'number' or entry.value::numeric<0 then raise exception 'SNS_STOCK_NEGATIVE_OR_INVALID'; end if;
  end loop;
  if new.data ? 'qty' and abs((select coalesce(sum(value::numeric),0) from jsonb_each(new.data->'bq'))-(new.data->>'qty')::numeric)>0.000001 then raise exception 'SNS_STOCK_DISTRIBUTION_MISMATCH'; end if;
 end if;
 return new;
end;
$$;
revoke all on function public.sns_r75_stock_boundary() from public,anon,authenticated;
drop trigger if exists sns_r75_stock_boundary on public.v2_records;
create trigger sns_r75_stock_boundary before insert or update or delete on public.v2_records for each row execute function public.sns_r75_stock_boundary();

create or replace function public.sns_r75_site_guard() returns trigger language plpgsql security definer set search_path='' as $$
declare previous jsonb:='{}'; entry record; branch text;
begin
 if auth.uid() is null then return null; end if;
 if tg_op='UPDATE' then previous:=old.data; end if;
 if new.kind='products' and jsonb_typeof(new.data->'bq')='object' then
  for entry in select key,value from jsonb_each(new.data->'bq') loop
   if entry.value::numeric<>0 and previous->'bq'->entry.key is distinct from entry.value and left(entry.key,14)<>'__sns_transit_' and not exists(
     select from public.v2_records where org_id=new.org_id and kind='branches' and local_id=entry.key
   ) then raise exception 'SNS_STOCK_UNKNOWN_WAREHOUSE'; end if;
  end loop;
 elsif new.kind in ('stockMoves','waste','sales','purchases','returns','cash','expenses','stockTakes','heldSales') then
  branch:=new.data->>'branch';
  if nullif(branch,'') is not null and previous->>'branch' is distinct from branch and left(branch,14)<>'__sns_transit_' and not exists(select from public.v2_records where org_id=new.org_id and kind='branches' and local_id=branch) then raise exception 'SNS_STOCK_UNKNOWN_WAREHOUSE'; end if;
 end if;
 return null;
end;
$$;
revoke all on function public.sns_r75_site_guard() from public,anon,authenticated;
drop trigger if exists sns_r75_site_guard on public.v2_records;
create constraint trigger sns_r75_site_guard after insert or update on public.v2_records deferrable initially deferred for each row execute function public.sns_r75_site_guard();

create or replace function public.sns_r75_waste_guard() returns trigger language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); member_role text; member_branch text; event jsonb; original jsonb; stock jsonb; prior jsonb; movement jsonb;
 fresh jsonb:=coalesce(nullif(current_setting('sns.r75_stock_fresh',true),''),'{}')::jsonb;
 before_rows jsonb:=coalesce(nullif(current_setting('sns.r75_stock_before',true),''),'{}')::jsonb;
 qty numeric; unit_cost numeric; amount numeric; delta numeric; before_qty numeric; before_cost numeric; next_cost numeric; count_rows integer; branch text; key text; moved numeric;
 expected_lines jsonb; before_lot jsonb; after_lot jsonb;
begin
 if auth.uid() is null then return null; end if;
 select role,branch_id into member_role,member_branch from public.org_members where org_id=coalesce(new.org_id,old.org_id) and user_id=actor;
 if member_role not in ('manager','stockkeeper') or member_role is null then raise exception 'SNS_WASTE_FORBIDDEN'; end if;
 if tg_op='DELETE' then raise exception 'SNS_WASTE_HISTORY_IMMUTABLE'; end if;
 if tg_op='UPDATE' then
  if member_role<>'manager' or old.kind<>new.kind or new.org_id<>old.org_id or new.local_id<>old.local_id or (new.data-array['reversedBy','reversedAt','updatedAt','_dev']) is distinct from (old.data-array['reversedBy','reversedAt','updatedAt','_dev'])
    or (old.data ? 'reversedBy' and new.data->'reversedBy' is distinct from old.data->'reversedBy') then raise exception 'SNS_WASTE_HISTORY_IMMUTABLE'; end if;
  if new.data->>'reversedBy' is null or not exists(select from public.v2_records where org_id=new.org_id and kind='waste' and local_id=new.data->>'reversedBy' and data->>'reversalOf'=new.local_id) then raise exception 'SNS_WASTE_REVERSAL_REQUIRED'; end if;
  return null;
 end if;
 event:=new.data;branch:=event->>'branch';
 if event->>'postingVersion' is distinct from '75' then raise exception 'SNS_WASTE_CLIENT_UPDATE_REQUIRED'; end if;
 if event->>'id' is distinct from new.local_id or coalesce(event->>'date','') !~ '^\d{4}-\d{2}-\d{2}$' or (event->>'date')::date>(statement_timestamp() at time zone 'Africa/Cairo')::date
   or nullif(branch,'') is null or (member_branch is not null and member_branch<>branch) then raise exception 'SNS_WASTE_INVALID'; end if;
 if not exists(select from public.v2_records where org_id=new.org_id and kind='branches' and local_id=branch) then raise exception 'SNS_WASTE_INVALID'; end if;
 select data into stock from public.v2_records where org_id=new.org_id and kind='products' and local_id=event->>'pid';
 prior:=before_rows->(event->>'pid');
 if stock is null or prior is null or (coalesce(stock->>'trackBatch','false')<>'false' and not(event ? 'batchId')) or coalesce(stock->>'trackSerial','false')<>'false' then raise exception 'SNS_WASTE_PRODUCT_REVIEW'; end if;
 if jsonb_typeof(event->'qty') is distinct from 'number' or jsonb_typeof(event->'unitCost') is distinct from 'number' or jsonb_typeof(event->'value') is distinct from 'number' then raise exception 'SNS_WASTE_INVALID'; end if;
 qty:=(event->>'qty')::numeric;unit_cost:=(event->>'unitCost')::numeric;amount:=(event->>'value')::numeric;
 before_qty:=(prior->>'qty')::numeric;before_cost:=coalesce((prior->>'cost')::numeric,0);next_cost:=coalesce((stock->>'cost')::numeric,0);
 if qty=0 or unit_cost<0 or amount<>round(amount,2) or abs(amount-round(qty*unit_cost,2))>0.01 then raise exception 'SNS_WASTE_INVALID'; end if;
 if event ? 'batchId' then
  select value into before_lot from jsonb_array_elements(prior->'batches') where value->>'id'=event->>'batchId';
  select value into after_lot from jsonb_array_elements(stock->'batches') where value->>'id'=event->>'batchId';
  if before_lot is null or after_lot is null or before_lot->>'branch' is distinct from branch or (before_lot-'qty') is distinct from (after_lot-'qty')
    or (after_lot->>'qty')::numeric<>(before_lot->>'qty')::numeric-qty or (after_lot->>'qty')::numeric<0
    or exists(select from jsonb_array_elements(prior->'batches') b where b->>'id'<>event->>'batchId' and not (stock->'batches' @> jsonb_build_array(b)))
    or ((event->'batchSnapshot')-'qty') is distinct from (before_lot-'qty')
    or (not(event ? 'reversalOf') and event->'batchSnapshot' is distinct from before_lot)
    or jsonb_array_length(stock->'batches')<>jsonb_array_length(prior->'batches') then raise exception 'SNS_WASTE_LOT_MISMATCH'; end if;
 end if;
 select count(*) into count_rows from public.v2_records r where org_id=new.org_id and kind='waste' and r.data->>'pid'=event->>'pid' and coalesce(fresh->'waste','[]') ? r.id::text;
 if count_rows<>1 then raise exception 'SNS_WASTE_SEPARATE_SYNC'; end if;
 if event ? 'reversalOf' then
  if member_role<>'manager' then raise exception 'SNS_WASTE_FORBIDDEN'; end if;
  select data into original from public.v2_records where org_id=new.org_id and kind='waste' and local_id=event->>'reversalOf';
  if original is null or original->'batchId' is distinct from event->'batchId' or original->'batchSnapshot' is distinct from event->'batchSnapshot' or original ? 'reversalOf' or original->>'reversedBy' is distinct from new.local_id or original->>'pid' is distinct from event->>'pid'
    or original->>'branch' is distinct from branch or qty<>-(original->>'qty')::numeric or amount<>-(original->>'value')::numeric
    or unit_cost<>(original->>'unitCost')::numeric or (event->>'date')::date<(original->>'date')::date or nullif(btrim(event->>'reason'),'') is null then raise exception 'SNS_WASTE_INVALID_REVERSAL'; end if;
  select count(*) into count_rows from public.v2_records where org_id=new.org_id and kind='waste' and data->>'reversalOf'=event->>'reversalOf';
  if count_rows<>1 or qty>=0 or before_qty-qty<=0 or abs(round(next_cost*(before_qty-qty),2)-round(before_qty*before_cost-amount,2))>0.01 then raise exception 'SNS_WASTE_INVALID_REVERSAL'; end if;
 else
  if qty<=0 or amount<0 or unit_cost<>before_cost or next_cost<>before_cost then raise exception 'SNS_WASTE_COST_REVIEW'; end if;
 end if;
 select data into movement from public.v2_records r where org_id=new.org_id and kind='stockMoves' and local_id=event->>'stockMoveId' and coalesce(fresh->'stockMoves','[]') ? r.id::text;
 if movement is null or movement->>'pid' is distinct from event->>'pid' or movement->>'ref' is distinct from new.local_id
   or movement->>'branch' is distinct from branch or movement->>'date' is distinct from event->>'date' or (movement->>'delta')::numeric<>-qty then raise exception 'SNS_WASTE_MOVEMENT_REQUIRED'; end if;
 if abs(amount)>0 then
  expected_lines:=case when qty>0 then jsonb_build_array(jsonb_build_object('code','5290','debit',amount,'credit',0),jsonb_build_object('code','1400','debit',0,'credit',amount))
    else jsonb_build_array(jsonb_build_object('code','1400','debit',-amount,'credit',0),jsonb_build_object('code','5290','debit',0,'credit',-amount)) end;
  if movement->'postingLines' is distinct from expected_lines then raise exception 'SNS_WASTE_POSTING_REQUIRED'; end if;
 elsif coalesce(movement->'postingLines','[]')<>'[]'::jsonb then raise exception 'SNS_WASTE_POSTING_REQUIRED';
 end if;
 select count(*) into count_rows from public.v2_records where org_id=new.org_id and kind='waste' and data->>'stockMoveId'=event->>'stockMoveId';
 if count_rows<>1 then raise exception 'SNS_WASTE_MOVEMENT_REUSED'; end if;
 select coalesce(sum((r.data->>'delta')::numeric),0) into delta from public.v2_records r where org_id=new.org_id and kind='stockMoves' and r.data->>'pid'=event->>'pid' and coalesce(fresh->'stockMoves','[]') ? r.id::text;
 if (stock->>'qty')::numeric<>before_qty+delta then raise exception 'SNS_WASTE_STOCK_MISMATCH'; end if;
 for key in select jsonb_object_keys(coalesce(prior->'bq','{}')||coalesce(stock->'bq','{}')) loop
  select coalesce(sum((r.data->>'delta')::numeric),0) into moved from public.v2_records r where org_id=new.org_id and kind='stockMoves' and r.data->>'pid'=event->>'pid' and r.data->>'branch'=key and coalesce(fresh->'stockMoves','[]') ? r.id::text;
  if coalesce((stock->'bq'->>key)::numeric,0)<>coalesce((prior->'bq'->>key)::numeric,0)+moved then raise exception 'SNS_WASTE_STOCK_MISMATCH'; end if;
 end loop;
 if not exists(select from public.v2_records r where org_id=new.org_id and kind='audit' and data->>'actorId'=actor::text and data#>>'{stockEvent,id}'=new.local_id and coalesce(fresh->'audit','[]') ? r.id::text) then raise exception 'SNS_WASTE_AUDIT_REQUIRED'; end if;
 return null;
end;
$$;
revoke all on function public.sns_r75_waste_guard() from public,anon,authenticated;
drop trigger if exists sns_r75_waste_guard on public.v2_records;
create constraint trigger sns_r75_waste_guard after update on public.v2_records deferrable initially deferred for each row when(new.kind='waste' or old.kind='waste') execute function public.sns_r75_waste_guard();
drop trigger if exists sns_r75_waste_insert_guard on public.v2_records;
create constraint trigger sns_r75_waste_insert_guard after insert on public.v2_records deferrable initially deferred for each row when(new.kind='waste') execute function public.sns_r75_waste_guard();
drop trigger if exists sns_r75_waste_delete_guard on public.v2_records;
create constraint trigger sns_r75_waste_delete_guard after delete on public.v2_records deferrable initially deferred for each row when(old.kind='waste') execute function public.sns_r75_waste_guard();
commit;
