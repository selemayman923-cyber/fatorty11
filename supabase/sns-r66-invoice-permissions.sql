begin;
create or replace function public.sns_r66_invoice_permissions() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=auth.uid();
  shop uuid;
  collection text;
  member_role text;
  member_branch text;
  prior jsonb;
  document jsonb;
  sale_fields text[]:=array['items','sub','total','disc','vat','vatP','no','date','branch','voided',
    'replacementSaleId','replacesSaleId','correctionReason','invoiceNote'];
  payment_fields text[]:=array['paidAmount','dueAmount','settlementRefs','updatedAt','_dev'];
begin
  if tg_op='DELETE' then
    shop:=old.org_id; collection:=old.kind;
  else
    shop:=new.org_id; collection:=new.kind; document:=new.data;
  end if;
  if tg_op<>'INSERT' then prior:=old.data; end if;
  if actor is null or shop is null or collection not in ('purchases','sales') or
    exists(select from public.orgs where id=shop and owner_id=actor) then
    if tg_op='DELETE' then return old; end if;
    return new;
  end if;
  select role,branch_id into member_role,member_branch
  from public.org_members where org_id=shop and user_id=actor;

  if collection='purchases' then
    -- The stockkeeper can receive on credit against a purchase order in scope.
    if tg_op='INSERT' and member_role='stockkeeper' and
      document->>'payMethod'='credit' and document->'paidAmount'='0'::jsonb and
      not (document ?| array['replacesPurchaseId','correctionReason','priceAdjustment','purchaseExpenseId','voided']) and
      exists(select from public.v2_records orders
        where orders.org_id=shop and orders.kind='purchaseOrders' and orders.local_id=document->>'purchaseOrderId'
          and orders.data->>'branch'=document->>'branch'
          and (member_branch is null or orders.data->>'branch'=member_branch)
          and coalesce(orders.data->>'supplierId','')=coalesce(document->>'supplierId','')
          and orders.data->>'status' in ('pending','partial','received')) then
      return new;
    end if;
    if tg_op='UPDATE' and member_role in ('accountant','manager') and
      (prior-payment_fields) is not distinct from (document-payment_fields) then
      return new;
    end if;
    raise exception 'SNS_PURCHASE_OWNER_REQUIRED' using errcode='42501';
  end if;

  -- Cashier corrections retain the existing finance RPC checks.
  if member_role is distinct from 'cashier' and (
    tg_op='DELETE' or
    (tg_op='INSERT' and document ?| array['replacesSaleId','correctionReason']) or
    (tg_op='UPDATE' and
      (select jsonb_object_agg(field,prior->field) from unnest(sale_fields) as fields(field)) is distinct from
      (select jsonb_object_agg(field,document->field) from unnest(sale_fields) as fields(field)))
  ) then raise exception 'SNS_SALE_CORRECTION_ROLE_REQUIRED' using errcode='42501'; end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function public.sns_r66_invoice_permissions() from public,anon,authenticated;
drop trigger if exists sns_r66_invoice_permissions on public.v2_records;
create trigger sns_r66_invoice_permissions before insert or update or delete on public.v2_records
for each row execute function public.sns_r66_invoice_permissions();
commit;
