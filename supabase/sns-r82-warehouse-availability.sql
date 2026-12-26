-- SNS r82: sns_warehouse_availability — نسخة طبق الأصل من التعريف المتركب على الإنتاج (16 ديسمبر 2026).
-- الإنتاج فيه الدالة دي بالفعل؛ الملف هنا للتوثيق وللبيئات الجديدة بس.
-- لو preflight قال availability_installed = true: متشغلش الملف ده.
begin;
do $$ begin
  if to_regclass('public.v2_records') is null or to_regclass('public.org_members') is null then
    raise exception 'SNS_R82_PREREQUISITES_MISSING';
  end if;
end; $$;
CREATE OR REPLACE FUNCTION public.sns_warehouse_availability(p_org uuid, p_product text)
 RETURNS TABLE(branch_id text, on_hand numeric, reserved numeric, available numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  stock jsonb;
begin
  if not exists (
    select 1 from public.org_members m
    where m.org_id=p_org and m.user_id=auth.uid() and m.role in ('manager','cashier','stockkeeper')
  ) then
    raise exception 'SNS_AVAILABILITY_FORBIDDEN' using errcode='42501';
  end if;

  select v.data into stock from public.v2_records v
  where v.org_id=p_org and v.kind='products' and v.local_id=p_product;
  if not found or jsonb_typeof(stock->'bq') is distinct from 'object'
    or jsonb_typeof(stock->'qty') is distinct from 'number'
    or stock->>'itemType' in ('menu','service')
    or (case when jsonb_typeof(stock->'components')='array' then jsonb_array_length(stock->'components') else 0 end)>0 then
    return;
  end if;

  return query
  with site_stock as (
    select v.local_id as site,
      greatest(0,least(
        coalesce((stock->'bq'->>v.local_id)::numeric,0),(stock->>'qty')::numeric
      )) as quantity
    from public.v2_records v
    where v.org_id=p_org and v.kind='branches' and v.local_id is not null
  ), holds as (
    select h.data->>'branch' as site,sum((line->>'qty')::numeric) as units
    from public.v2_records h
    cross join lateral jsonb_array_elements(case when jsonb_typeof(h.data->'stock')='array' then h.data->'stock' else '[]'::jsonb end) line
    where h.org_id=p_org and h.kind='heldSales' and h.data->>'type'='stockHold'
      and h.data->>'status'='active' and (h.data->>'expiresAt')::timestamptz>statement_timestamp()
      and line->>'pid'=p_product and jsonb_typeof(line->'qty')='number' and (line->>'qty')::numeric>0
    group by h.data->>'branch'
  )
  select s.site,s.quantity,coalesce(h.units,0),greatest(0,s.quantity-coalesce(h.units,0))
  from site_stock s left join holds h using (site)
  order by s.site;
end;
$function$;
revoke all on function public.sns_warehouse_availability(uuid,text) from public,anon;
grant execute on function public.sns_warehouse_availability(uuid,text) to authenticated;
commit;
