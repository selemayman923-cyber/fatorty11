-- Compatibility installer for direct sync or the observed r28 balance-guard wrapper.
-- Supersedes the old r72 installer for an installation not yet upgraded.
-- Run only after reviewing preflight and verifying a recoverable backup.
-- Apply on an isolated copy after checked sync and period protection.
-- Adds accountant access to existing-employee financial movements only.
begin;
create table if not exists public.sns_r72_migration_state(name text primary key,definition text not null);
alter table public.sns_r72_migration_state enable row level security;
revoke all on public.sns_r72_migration_state from public,anon,authenticated;
do $migration$
declare
  definition text;
  outer_definition text;
  target regprocedure;
  target_signature text;
  saved_target text;
  prior text;
  installed text;
  stored_outer text;
  matches integer;
  pattern text := '(actor_role = ''accountant'' and record_kind = any\(array\[)([^]]*)(\]\))';
begin
  outer_definition:=pg_get_functiondef('public.sns_apply_changes_checked(uuid,jsonb,jsonb,jsonb,jsonb,uuid)'::regprocedure);
  if outer_definition ~ pattern then
    target_signature:='public.sns_apply_changes_checked(uuid,jsonb,jsonb,jsonb,jsonb,uuid)';
  elsif position('public.sns_apply_changes_checked_base_r28(p_org,p_upserts,p_deletes,p_settings,p_settings_base,p_batch)' in outer_definition)>0 then
    target_signature:='public.sns_apply_changes_checked_base_r28(uuid,jsonb,jsonb,jsonb,jsonb,uuid)';
  else raise exception 'SNS_R72_UNSUPPORTED_SYNC_DEFINITION'; end if;
  target:=to_regprocedure(target_signature);
  if target is null then raise exception 'SNS_R72_UNSUPPORTED_SYNC_DEFINITION'; end if;
  if target_signature like '%_base_r28(%' and
    (has_function_privilege('anon',target,'EXECUTE') or has_function_privilege('authenticated',target,'EXECUTE')) then
    raise exception 'SNS_R72_INTERNAL_BASE_EXPOSED'; end if;
  definition:=pg_get_functiondef(target);
  select count(*) into matches from regexp_matches(definition,pattern,'g');
  if matches<>1 then raise exception 'SNS_R72_UNSUPPORTED_SYNC_DEFINITION'; end if;
  select s.definition into saved_target from public.sns_r72_migration_state s where name='compat_target_signature';
  if saved_target is null then
    if exists(select from public.sns_r72_migration_state where name in ('checked_sync_before_r72','checked_sync_after_r72'))
      or exists(select from regexp_matches(definition,pattern) parts where parts[2] like '%''employees''%') then
      raise exception 'SNS_R72_EXISTING_INSTALLATION_REVIEW_REQUIRED'; end if;
    insert into public.sns_r72_migration_state(name,definition) values
      ('compat_target_signature',target_signature),('compat_before',definition),('compat_outer',outer_definition);
  else
    if saved_target<>target_signature then raise exception 'SNS_R72_SYNC_CHANGED_REVIEW_REQUIRED'; end if;
    select s.definition into prior from public.sns_r72_migration_state s where name='compat_before';
    select s.definition into installed from public.sns_r72_migration_state s where name='compat_after';
    select s.definition into stored_outer from public.sns_r72_migration_state s where name='compat_outer';
    if prior is null or installed is null or (definition is distinct from prior and definition is distinct from installed)
      or (target_signature like '%_base_r28(%' and outer_definition is distinct from stored_outer) then
      raise exception 'SNS_R72_SYNC_CHANGED_REVIEW_REQUIRED'; end if;
  end if;
  if not exists(select from regexp_matches(definition,pattern) parts where parts[2] like '%''employees''%') then
    execute regexp_replace(definition,pattern,'\1\2,''employees''\3');
  end if;
  insert into public.sns_r72_migration_state(name,definition) values('compat_after',pg_get_functiondef(target))
    on conflict(name) do nothing;
  if target_signature like '%_base_r28(%' then
    if pg_get_functiondef('public.sns_apply_changes_checked(uuid,jsonb,jsonb,jsonb,jsonb,uuid)'::regprocedure) is distinct from outer_definition then
      raise exception 'SNS_R72_OUTER_SYNC_CHANGED'; end if;
  end if;
end;
$migration$;

create or replace function public.sns_can_post_staff_finance(p_org uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select from public.org_members where org_id=p_org and user_id=auth.uid() and role in ('manager','accountant'));
$$;
revoke all on function public.sns_can_post_staff_finance(uuid) from public,anon;
grant execute on function public.sns_can_post_staff_finance(uuid) to authenticated;

-- Per-transaction insert provenance prevents reusing an old cash/expense/audit row.
create or replace function public.sns_r72_staff_insert_context() returns trigger
language plpgsql security definer set search_path='' as $$
declare inserted jsonb:=coalesce(nullif(current_setting('sns.staff_finance_inserted',true),''),'{}')::jsonb;
begin
  if (new.kind='cash' and new.data ? 'employeePayment') or
     (new.kind='expenses' and new.data ? 'employeeId' and new.data ? 'payrollPaymentId') or
     (new.kind='audit' and new.data ? 'staffFinance') then
    inserted:=jsonb_set(inserted,array[new.kind],coalesce(inserted->new.kind,'[]')||to_jsonb(new.id::text),true);
    perform set_config('sns.staff_finance_inserted',inserted::text,true);
  end if;
  return new;
end;
$$;
revoke all on function public.sns_r72_staff_insert_context() from public,anon,authenticated;
drop trigger if exists sns_r72_staff_insert_context on public.v2_records;
create trigger sns_r72_staff_insert_context after insert on public.v2_records
  for each row when ((new.kind='cash' and new.data ? 'employeePayment') or
    (new.kind='expenses' and new.data ? 'employeeId' and new.data ? 'payrollPaymentId') or
    (new.kind='audit' and new.data ? 'staffFinance')) execute function public.sns_r72_staff_insert_context();

create or replace function public.sns_r72_staff_finance_guard() returns trigger
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); member_role text; member_branch text;
  prior jsonb; document jsonb; field text; previous_rows jsonb; next_rows jsonb;
  entry jsonb; previous_entry jsonb; movement jsonb; added jsonb:='[]';
  movement_kind text; identifier text; employee_id text; branch text; account text; entry_date text;
  amount numeric; advance numeric; gross numeric; outstanding numeric; paid_deductions numeric:=0;
  records_count integer; i integer; locked_before text;
  inserted jsonb:=coalesce(nullif(current_setting('sns.staff_finance_inserted',true),''),'{}')::jsonb;
begin
  if coalesce(new.kind,old.kind) is distinct from 'employees' or actor is null then return null; end if;
  if tg_op='DELETE' then document:=old.data; else document:=new.data; end if;
  select role,branch_id into member_role,member_branch from public.org_members
    where org_id=coalesce(new.org_id,old.org_id) and user_id=actor;
  if member_role is distinct from 'accountant' then return null; end if;
  if tg_op<>'UPDATE' then raise exception 'SNS_STAFF_FINANCE_ONLY' using errcode='42501'; end if;
  prior:=old.data; employee_id:=new.local_id;
  if new.org_id is distinct from old.org_id or new.local_id is distinct from old.local_id or
    (prior-array['payments','advances','advRepays','updatedAt','_dev']) is distinct from
    (document-array['payments','advances','advRepays','updatedAt','_dev']) then
    raise exception 'SNS_STAFF_FINANCE_ONLY' using errcode='42501';
  end if;
  foreach field in array array['payments','advances','advRepays'] loop
    previous_rows:=coalesce(nullif(prior->field,'null'::jsonb),'[]'); next_rows:=coalesce(nullif(document->field,'null'::jsonb),'[]');
    if jsonb_typeof(previous_rows)<>'array' or jsonb_typeof(next_rows)<>'array' or
      jsonb_array_length(next_rows)<jsonb_array_length(previous_rows) then raise exception 'SNS_STAFF_HISTORY_IMMUTABLE'; end if;
    for i in 0..jsonb_array_length(previous_rows)-1 loop
      previous_entry:=previous_rows->i; entry:=next_rows->i;
      if field='advances' then
        if (previous_entry-'dedPaid') is distinct from (entry-'dedPaid') or
          coalesce((entry->>'dedPaid')::numeric,0)<coalesce((previous_entry->>'dedPaid')::numeric,0) or
          coalesce((entry->>'dedPaid')::numeric,0)>(entry->>'amount')::numeric then raise exception 'SNS_STAFF_HISTORY_IMMUTABLE'; end if;
        paid_deductions:=paid_deductions+coalesce((entry->>'dedPaid')::numeric,0)-coalesce((previous_entry->>'dedPaid')::numeric,0);
      elsif previous_entry is distinct from entry then raise exception 'SNS_STAFF_HISTORY_IMMUTABLE'; end if;
    end loop;
    for i in jsonb_array_length(previous_rows)..jsonb_array_length(next_rows)-1 loop
      added:=added||jsonb_build_array(jsonb_build_object('kind',field,'entry',next_rows->i));
    end loop;
  end loop;
  if jsonb_array_length(added)=0 and paid_deductions=0 then return null; end if;
  if jsonb_array_length(added)<>1 then raise exception 'SNS_STAFF_ONE_MOVEMENT_REQUIRED'; end if;
  movement_kind:=added->0->>'kind';entry:=added->0->'entry'; identifier:=entry->>'id';
  if exists(select from jsonb_array_elements(coalesce(nullif(prior->'advances','null'::jsonb),'[]')||
      coalesce(nullif(prior->'payments','null'::jsonb),'[]')||coalesce(nullif(prior->'advRepays','null'::jsonb),'[]')) previous_record
      where previous_record->>'id'=identifier) then raise exception 'SNS_STAFF_MOVEMENT_DUPLICATE'; end if;
  amount:=(entry->>'amount')::numeric; advance:=coalesce((entry->>'adv')::numeric,0);
  branch:=entry->>'branch'; account:=coalesce(entry->>'acct','cash');entry_date:=entry->>'date';
  if coalesce(identifier,'')='' or amount is null or amount<0 or amount>1000000000 or amount<>round(amount,2) or
    (movement_kind<>'payments' and amount=0) or
    (member_branch is not null and member_branch is distinct from branch) or
    not exists(select from public.v2_records r where r.org_id=new.org_id and r.kind='branches' and r.local_id=branch) or
    (account<>'cash' and not exists(select from public.v2_records r where r.org_id=new.org_id and r.kind='banks' and r.local_id=account)) then
    raise exception 'SNS_STAFF_INVALID_MOVEMENT';
  end if;
  if entry_date !~ '^\d{4}-\d{2}-\d{2}$' or entry_date::date::text is distinct from entry_date or
    entry_date>(now() at time zone 'Africa/Cairo')::date::text then raise exception 'SNS_STAFF_INVALID_DATE'; end if;
  select coalesce(data#>>'{settings,lockBefore}','') into locked_before from public.v2_settings where org_id=new.org_id;
  if entry_date<=coalesce(locked_before,'') then raise exception 'SNS_ACCOUNTING_PERIOD_LOCKED'; end if;
  select coalesce(sum((row->>'amount')::numeric),0) into outstanding from jsonb_array_elements(coalesce(nullif(prior->'advances','null'::jsonb),'[]')) row;
  outstanding:=outstanding-(select coalesce(sum((row->>'adv')::numeric),0) from jsonb_array_elements(coalesce(nullif(prior->'payments','null'::jsonb),'[]')) row)
    -(select coalesce(sum((row->>'amount')::numeric),0) from jsonb_array_elements(coalesce(nullif(prior->'advRepays','null'::jsonb),'[]')) row);
  if (movement_kind='advRepays' and amount>outstanding) or paid_deductions>(case when movement_kind='payments' then advance else 0 end) then
    raise exception 'SNS_STAFF_ADVANCE_BALANCE'; end if;
  if movement_kind='payments' then
    if jsonb_typeof(entry->'base') is distinct from 'number' or exists(
      select from jsonb_each(entry) parameter where parameter.key=any(array['inc','bon','pen','adv','absDays','absAmount'])
        and (jsonb_typeof(parameter.value)<>'number' or (parameter.value#>>'{}')::numeric<0 or
          (parameter.value#>>'{}')::numeric>1000000000)
    ) then raise exception 'SNS_STAFF_INVALID_PAYROLL'; end if;
    if coalesce(entry->>'month','') !~ '^\d{4}-(0[1-9]|1[0-2])$' or
      exists(select from jsonb_array_elements(coalesce(nullif(prior->'payments','null'::jsonb),'[]')) row where row->>'month'=entry->>'month') then
      raise exception 'SNS_STAFF_PAYROLL_DUPLICATE'; end if;
    gross:=round((entry->>'base')::numeric+coalesce((entry->>'inc')::numeric,0)+coalesce((entry->>'bon')::numeric,0)
      -coalesce((entry->>'pen')::numeric,0)-coalesce((entry->>'absAmount')::numeric,0),2);
    if (entry->>'base')::numeric is distinct from coalesce((prior->>'salary')::numeric,0) or
      advance<0 or advance>outstanding or advance>greatest(0,gross) or amount<>greatest(0,gross-advance) or gross<=0 then
      raise exception 'SNS_STAFF_INVALID_PAYROLL'; end if;
    select count(*) into records_count from public.v2_records r where r.org_id=new.org_id and r.kind='expenses' and coalesce(inserted->'expenses','[]') ? r.id::text
      and data->>'payrollPaymentId'=identifier and data->>'employeeId'=employee_id and data->>'branch'=branch and data->>'acct'=account and data->>'date'=entry_date
      and (data->>'amount')::numeric=amount+advance;
    if records_count<>1 then raise exception 'SNS_STAFF_EXPENSE_REQUIRED'; end if;
  elsif paid_deductions<>0 then raise exception 'SNS_STAFF_ADVANCE_BALANCE'; end if;
  if amount>0 then
    select count(*) into records_count from public.v2_records r where r.org_id=new.org_id and r.kind='cash' and coalesce(inserted->'cash','[]') ? r.id::text
      and data->>'ref'=identifier and data#>>'{employeePayment,employee}'=employee_id
      and data#>>'{employeePayment,id}'=identifier
      and data#>>'{employeePayment,kind}'=(case movement_kind when 'payments' then 'salary' when 'advRepays' then 'repayment' else 'advance' end)
      and data->>'type'=case when movement_kind='advRepays' then 'in' else 'out' end
      and data->>'branch'=branch and coalesce(data->>'acct','cash')=account and data->>'date'=entry_date and (data->>'amount')::numeric=amount;
    if records_count<>1 then raise exception 'SNS_STAFF_CASH_REQUIRED'; end if;
  end if;
  if not exists(select from public.v2_records r where r.org_id=new.org_id and r.kind='audit' and coalesce(inserted->'audit','[]') ? r.id::text and data->>'actorId'=actor::text
    and data#>>'{staffFinance,id}'=identifier and data#>>'{staffFinance,employee}'=employee_id) then raise exception 'SNS_STAFF_AUDIT_REQUIRED'; end if;
  return null;
end;
$$;
revoke all on function public.sns_r72_staff_finance_guard() from public,anon,authenticated;
drop trigger if exists sns_r72_staff_finance_guard on public.v2_records;
create constraint trigger sns_r72_staff_finance_guard after update on public.v2_records
  deferrable initially deferred for each row when (new.kind='employees' or old.kind='employees')
  execute function public.sns_r72_staff_finance_guard();
drop trigger if exists sns_r72_staff_finance_insert_guard on public.v2_records;
create constraint trigger sns_r72_staff_finance_insert_guard after insert on public.v2_records
  deferrable initially deferred for each row when (new.kind='employees') execute function public.sns_r72_staff_finance_guard();
drop trigger if exists sns_r72_staff_finance_delete_guard on public.v2_records;
create constraint trigger sns_r72_staff_finance_delete_guard after delete on public.v2_records
  deferrable initially deferred for each row when (old.kind='employees') execute function public.sns_r72_staff_finance_guard();
commit;
