-- Additive supplier-finance guards, retaining the public balance wrapper and r72.
begin;
create table if not exists public.sns_r76_migration_state(id boolean primary key default true check(id),settlement_definition text not null);
alter table public.sns_r76_migration_state enable row level security;
revoke all on public.sns_r76_migration_state from public,anon,authenticated;
do $install$
declare body text; needle text:=$needle$    amount := (doc#>>'{invoiceSettlement,amount}')::numeric;
    if amount <= 0 then raise exception 'SNS_INVALID_SETTLEMENT'; end if;$needle$;
patch text:=$patch$    amount := (doc#>>'{invoiceSettlement,amount}')::numeric;
    -- SNS_R76_PURCHASE_PAYMENT_CORRECTION. The independent deferred guard validates fresh cash, owner, snapshots, postings and audit.
    if ref->>'kind'='cash' and doc#>>'{supplierFinance,action}'='invoicePaymentCorrection' then
      if invoice_kind<>'purchase' or amount>=0 or doc->>'type'<>'in'
        or (doc->>'amount')::numeric<>-amount or doc->>'ref' is distinct from old.local_id
        or doc#>>'{invoicePayment,kind}' is distinct from 'purchase'
        or not exists(select from public.orgs where id=old.org_id and owner_id=auth.uid()) then
        raise exception 'SNS_INVALID_SETTLEMENT';
      end if;
      paid_delta:=paid_delta+amount;due_delta:=due_delta+amount;continue;
    end if;
    if amount <= 0 then raise exception 'SNS_INVALID_SETTLEMENT'; end if;$patch$;
begin
 if to_regprocedure('public.sns_stock_events_ready()') is null or to_regprocedure('public.sns_check_invoice_settlement()') is null
 or not exists(select from pg_trigger where tgrelid=to_regclass('public.v2_records') and tgname='sns_guard_locked_accounting_record' and tgenabled in ('O','A'))
 or not exists(select from pg_trigger where tgrelid=to_regclass('public.v2_records') and tgname='sns_check_invoice_settlement' and tgenabled in ('O','A'))
 or not exists(select from pg_trigger where tgrelid=to_regclass('public.v2_records') and tgname='sns_r75_stock_boundary' and tgenabled in ('O','A')) then raise exception 'SNS_R76_PREREQUISITES_MISSING'; end if;
 body:=pg_get_functiondef('public.sns_check_invoice_settlement()'::regprocedure);
 if position('SNS_R76_PURCHASE_PAYMENT_CORRECTION' in body)=0 then
  if position(needle in body)=0 then raise exception 'SNS_R76_UNSUPPORTED_SETTLEMENT_CONTRACT'; end if;
  insert into public.sns_r76_migration_state(id,settlement_definition) values(true,body) on conflict(id) do nothing;
  execute replace(body,needle,patch);
 end if;
end;
$install$;
create or replace function public.sns_supplier_finance_ready() returns integer language sql stable set search_path='' as $$select 76;$$;
revoke all on function public.sns_supplier_finance_ready() from public,anon;
grant execute on function public.sns_supplier_finance_ready() to authenticated;

create or replace function public.sns_r76_finance_context() returns trigger language plpgsql security definer set search_path='' as $$
declare snapshots jsonb:=coalesce(nullif(current_setting('sns.r76_before',true),''),'{}')::jsonb;
 fresh jsonb:=coalesce(nullif(current_setting('sns.r76_fresh',true),''),'[]')::jsonb;key text;
begin
 if tg_op='UPDATE' then
  key:=old.org_id::text||':'||old.kind||':'||old.local_id;
  if not snapshots ? key then perform set_config('sns.r76_before',jsonb_set(snapshots,array[key],old.data,true)::text,true);end if;
 else perform set_config('sns.r76_fresh',(fresh||to_jsonb(new.id::text))::text,true);
 end if;
 return new;
end;$$;
revoke all on function public.sns_r76_finance_context() from public,anon,authenticated;
drop trigger if exists sns_r76_finance_before on public.v2_records;
create trigger sns_r76_finance_before before update on public.v2_records for each row when(old.kind in ('suppliers','purchases')) execute function public.sns_r76_finance_context();
drop trigger if exists sns_r76_finance_fresh on public.v2_records;
create trigger sns_r76_finance_fresh after insert on public.v2_records for each row when(new.kind in ('cash','audit')) execute function public.sns_r76_finance_context();

create or replace function public.sns_r76_supplier_finance_guard() returns trigger language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid();event jsonb:=new.data;meta jsonb:=new.data->'supplierFinance';action text:=meta->>'action';party jsonb;prior jsonb;invoice jsonb;old_invoice jsonb;
 snapshots jsonb:=coalesce(nullif(current_setting('sns.r76_before',true),''),'{}')::jsonb;fresh jsonb:=coalesce(nullif(current_setting('sns.r76_fresh',true),''),'[]')::jsonb;
 amount numeric;delta numeric;old_paid numeric;new_paid numeric;account text;expected jsonb;total_count int;refs jsonb;old_refs jsonb;
begin
 if actor is null then return null;end if;
 if not exists(select from public.orgs where id=new.org_id and owner_id=actor) then raise exception 'SNS_SUPPLIER_FINANCE_OWNER_REQUIRED' using errcode='42501';end if;
 if action is null or action not in ('advance','advanceRefund','invoicePaymentCorrection') or jsonb_typeof(event->'amount') is distinct from 'number'
  or nullif(btrim(meta->>'reason'),'') is null or length(meta->>'reason')>250 or event->>'cashPurpose' is distinct from 'supplierFinance'
  or coalesce(event->>'date','') !~ '^\d{4}-\d{2}-\d{2}$' or (event->>'date')::date>(statement_timestamp() at time zone 'Africa/Cairo')::date
  or not (fresh ? new.id::text) then raise exception 'SNS_SUPPLIER_FINANCE_INVALID';end if;
 amount:=(event->>'amount')::numeric;
 if amount<=0 or round(amount,2)<>amount then raise exception 'SNS_SUPPLIER_FINANCE_INVALID';end if;
 if not exists(select from public.v2_records where org_id=new.org_id and kind='branches' and local_id=event->>'branch') then raise exception 'SNS_SUPPLIER_FINANCE_INVALID';end if;
 account:=coalesce(event->>'acct','cash');
 if account<>'cash' and not exists(select from public.v2_records where org_id=new.org_id and kind='banks' and local_id=account) then raise exception 'SNS_SUPPLIER_FINANCE_INVALID_ACCOUNT';end if;
 select data into party from public.v2_records where org_id=new.org_id and kind='suppliers' and local_id=meta->>'supplierId';
 prior:=snapshots->(new.org_id::text||':suppliers:'||(meta->>'supplierId'));
 if party is null or prior is null or jsonb_typeof(prior->'balance') is distinct from 'number' or jsonb_typeof(party->'balance') is distinct from 'number'
  or (party-array['balance','updatedAt','_dev']) is distinct from (prior-array['balance','updatedAt','_dev']) then raise exception 'SNS_SUPPLIER_FINANCE_BALANCE_MISMATCH';end if;
 select count(*) into total_count from public.v2_records r where org_id=new.org_id and kind='cash' and fresh ? r.id::text and r.data#>>'{supplierFinance,supplierId}'=meta->>'supplierId';
 if total_count<>1 then raise exception 'SNS_SUPPLIER_FINANCE_SEPARATE_SYNC';end if;
 delta:=case when action='advance' then -amount else amount end;
 if (party->>'balance')::numeric<>(prior->>'balance')::numeric+delta or (meta->>'beforeBalance')::numeric is distinct from (prior->>'balance')::numeric
  or (meta->>'afterBalance')::numeric is distinct from (party->>'balance')::numeric then raise exception 'SNS_SUPPLIER_FINANCE_BALANCE_MISMATCH';end if;
 if action='advanceRefund' and amount>greatest(0,-(prior->>'balance')::numeric) then raise exception 'SNS_SUPPLIER_FINANCE_EXCEEDS_ADVANCE';end if;
 if event->>'type' is distinct from (case when action='advance' then 'out' else 'in' end) then raise exception 'SNS_SUPPLIER_FINANCE_INVALID';end if;
 expected:=case when action='advance' then jsonb_build_array(jsonb_build_object('code','2100','debit',amount,'credit',0),jsonb_build_object('code',case when account='cash' then '1100' else 'bank:'||account end,'debit',0,'credit',amount))
 else jsonb_build_array(jsonb_build_object('code',case when account='cash' then '1100' else 'bank:'||account end,'debit',amount,'credit',0),jsonb_build_object('code','2100','debit',0,'credit',amount)) end;
 if event->'postingLines' is distinct from expected then raise exception 'SNS_SUPPLIER_FINANCE_POSTING_MISMATCH';end if;
 if action='invoicePaymentCorrection' then
  select data into invoice from public.v2_records where org_id=new.org_id and kind='purchases' and local_id=meta->>'invoiceId';
  old_invoice:=snapshots->(new.org_id::text||':purchases:'||(meta->>'invoiceId'));
  old_paid:=(old_invoice->>'paidAmount')::numeric;new_paid:=(invoice->>'paidAmount')::numeric;
  if invoice is null or old_invoice is null or not(old_invoice ? 'posting') or old_invoice ? 'voided' or old_invoice ? 'priceAdjustment'
   or jsonb_array_length(coalesce(old_invoice->'installments','[]'))>0 or old_invoice->>'supplierId' is distinct from meta->>'supplierId'
   or event->>'branch' is distinct from old_invoice->>'branch' or account is distinct from coalesce(old_invoice->>'acct','cash')
   or (event->>'date')::date<(old_invoice->>'date')::date or old_paid is null or new_paid is null or old_paid<amount or new_paid<0 or jsonb_typeof(old_invoice->'dueAmount') is distinct from 'number' or jsonb_typeof(invoice->'dueAmount') is distinct from 'number' or old_paid+(old_invoice->>'dueAmount')::numeric is distinct from (old_invoice->>'total')::numeric
   or new_paid<>old_paid-amount or (invoice->>'dueAmount')::numeric is distinct from (old_invoice->>'dueAmount')::numeric+amount
   or (invoice-array['paidAmount','dueAmount','settlementRefs','updatedAt','_dev']) is distinct from (old_invoice-array['paidAmount','dueAmount','settlementRefs','updatedAt','_dev'])
   or event->>'ref' is distinct from meta->>'invoiceId' or event#>>'{invoicePayment,kind}' is distinct from 'purchase'
   or event#>>'{invoiceSettlement,invoiceId}' is distinct from meta->>'invoiceId' or (event#>>'{invoiceSettlement,amount}')::numeric is distinct from -amount then raise exception 'SNS_SUPPLIER_FINANCE_INVOICE_MISMATCH';end if;
  old_refs:=coalesce(old_invoice->'settlementRefs','[]');refs:=coalesce(invoice->'settlementRefs','[]');
  if refs is distinct from old_refs||jsonb_build_array(jsonb_build_object('kind','cash','id',new.local_id)) then raise exception 'SNS_SUPPLIER_FINANCE_INVOICE_MISMATCH';end if;
  if exists(select from public.v2_records where org_id=new.org_id and ((kind='returns' and data->>'refId'=meta->>'invoiceId') or
    (kind='cash' and data->>'ref'=meta->>'invoiceId' and data ? 'invoicePayment' and not(data ? 'supplierFinance')))) then raise exception 'SNS_SUPPLIER_FINANCE_LINKED_DOCUMENTS';end if;
 else
  if event->>'ref' is distinct from meta->>'supplierId' or nullif(meta->>'invoiceId','') is not null or event ? 'invoicePayment' or event ? 'invoiceSettlement' then raise exception 'SNS_SUPPLIER_FINANCE_INVALID';end if;
 end if;
 if not exists(select from public.v2_records r where org_id=new.org_id and kind='audit' and fresh ? r.id::text and data->>'actorId'=actor::text and data->>'branch'=event->>'branch' and data->>'supplierFinanceEvent'=new.local_id) then raise exception 'SNS_SUPPLIER_FINANCE_AUDIT_REQUIRED';end if;
 return null;
end;$$;
revoke all on function public.sns_r76_supplier_finance_guard() from public,anon,authenticated;
drop trigger if exists sns_r76_supplier_finance_guard on public.v2_records;
create constraint trigger sns_r76_supplier_finance_guard after insert on public.v2_records deferrable initially deferred for each row when(new.kind='cash' and new.data ? 'supplierFinance') execute function public.sns_r76_supplier_finance_guard();
commit;
