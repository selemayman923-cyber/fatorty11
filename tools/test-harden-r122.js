// r122 — تقوية الأمان (صلاحيات بس) على PGlite بشكل شبه الإنتاج:
// الفحص قراءة بس؛ التركيب (مرتين) بيقفل مسح المحل من برّه البرنامج والكتابة في النسخ القديمة ودوال الأدمن للزوار،
// وبيانات المحل (كل الجداول) بصمتها زي ما هي بالظبط؛ الحارس بيلغي كل حاجة لو العملية لمست أي صف؛
// صاحب المحل لسه يقدر يقرا ويعدّل محله، والأدمن لسه يقدر يشغّل دواله؛ والرجوع بيرجّع الصلاحيات من غير ما يلمس بيانات.
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const {ids,createAccountingDatabase,asActor}=require('./accounting-postgres-fixture');
(async()=>{const pg=await createAccountingDatabase();try{
  const file=async f=>(await fs.readFile('supabase/'+f,'utf8')).replaceAll('b1d7362e-d030-4ace-96b3-6985b2af8d18',ids.mainShop);
  // شكل الإنتاج: صلاحيات Supabase الافتراضية، والنسخ القديمة، ودوال الأدمن متاحة للكل
  await pg.exec(`
    do $$ begin if not exists (select from pg_roles where rolname='anon') then create role anon nologin; end if;
      if not exists (select from pg_roles where rolname='service_role') then create role service_role nologin; end if; end $$;
    grant all on public.orgs to anon, authenticated, service_role;
    create table public.v2_backups(id bigserial primary key, user_id uuid, data jsonb, created_at timestamptz default now());
    alter table public.v2_backups enable row level security;
    create policy "own backups" on public.v2_backups for all using (user_id::text = current_setting('request.jwt.claim.sub', true)) with check (user_id::text = current_setting('request.jwt.claim.sub', true));
    grant select, insert, update, delete, references, trigger on public.v2_backups to anon, authenticated;
    grant usage, select on sequence public.v2_backups_id_seq to anon, authenticated;
    insert into public.v2_backups(user_id,data) values ('${ids.owner}','{"products":[{"id":"r1","qty":40}]}'),('${ids.owner}','{"old":true}');
    create or replace function public.is_super_admin() returns boolean language sql stable as $$ select current_setting('request.jwt.claim.sub', true) = '${ids.owner}' $$;
    create function public.admin_list_orgs() returns setof public.orgs language sql security definer set search_path='' as $$ select * from public.orgs where public.is_super_admin() $$;
    create function public.admin_list_affiliates() returns int language sql security definer as $$ select 1 $$;
    create function public.delete_affiliate(p_id uuid) returns void language plpgsql security definer as $$ begin if not public.is_super_admin() then raise exception 'admin only'; end if; end $$;
    create function public.upsert_affiliate(p_id uuid, p_name text, p_code text, p_percent numeric, p_phone text) returns void language plpgsql security definer as $$ begin if not public.is_super_admin() then raise exception 'admin only'; end if; end $$;
    grant execute on function public.admin_list_orgs(), public.admin_list_affiliates(), public.delete_affiliate(uuid), public.upsert_affiliate(uuid,text,text,numeric,text) to authenticated, service_role;
    insert into public.v2_records(org_id,user_id,kind,local_id,data) values
      ('${ids.mainShop}','${ids.owner}','products','r1','{"id":"r1","name":"قطيفة","qty":40,"bq":{"main":40}}'),
      ('${ids.mainShop}','${ids.owner}','customers','w1','{"id":"w1","name":"ورشة","balance":1250}'),
      ('${ids.mainShop}','${ids.owner}','suppliers','s1','{"id":"s1","name":"مصنع","balance":9000}');`);
  const fingerprint=async()=>{const out={};
    for(const t of ['public.orgs','public.org_members','public.subscriptions','public.v2_records','public.v2_settings','public.v2_backups'])
      out[t]=(await pg.query(`select md5(coalesce(string_agg(to_jsonb(x)::text, '|' order by to_jsonb(x)::text),'')) h, count(*)::int n from ${t} x`)).rows[0];
    return out;};
  const can=async()=>(await pg.query(`select
    has_table_privilege('authenticated','public.orgs','DELETE') a_del, has_table_privilege('authenticated','public.orgs','TRUNCATE') a_trunc, has_table_privilege('anon','public.orgs','DELETE') n_del,
    has_table_privilege('authenticated','public.orgs','SELECT') a_sel, has_table_privilege('authenticated','public.orgs','UPDATE') a_upd, has_table_privilege('authenticated','public.orgs','INSERT') a_ins,
    has_table_privilege('authenticated','public.v2_backups','INSERT') b_ins, has_table_privilege('authenticated','public.v2_backups','SELECT') b_sel, has_table_privilege('anon','public.v2_backups','DELETE') b_ndel,
    has_function_privilege('anon','public.admin_list_orgs()','EXECUTE') f_anon, has_function_privilege('authenticated','public.admin_list_orgs()','EXECUTE') f_auth,
    has_function_privilege('anon','public.upsert_affiliate(uuid,text,text,numeric,text)','EXECUTE') f_anon2`)).rows[0];
  const before=await fingerprint(),canBefore=await can();
  assert.deepEqual([canBefore.a_del,canBefore.n_del,canBefore.b_ins,canBefore.f_anon],[true,true,true,true],'production-like open state');

  const pre=(await pg.query(await file('sns-r122-preflight.sql'))).rows;
  assert.ok(pre.some(r=>r['النوع']==='هيتقفل'&&/orgs/.test(r['البند'])));
  assert.ok(pre.some(r=>/v2_backups/.test(r['البند'])&&r['النوع']==='هيتقفل'));
  assert.ok(pre.some(r=>/admin_list_orgs/.test(r['البند'])));
  assert.equal(pre.find(r=>r['البند']==='products')['التفاصيل'],'1 سجل');
  assert.deepEqual(await fingerprint(),before,'the preflight changes nothing');
  console.log('PASS preflight lists what will close and the fabric shop counts, and changes nothing');

  // الحارس: لو العملية لمست أي صف، كله بيتلغي
  const touching=(await file('sns-r122-harden.sql')).replace("  -- الحارس: ولا صف اتغيّر","  update public.v2_records set data = data where kind = 'customers';\n  -- الحارس: ولا صف اتغيّر");
  await assert.rejects(pg.exec(touching),/SNS_R122_DATA_TOUCHED: public\.v2_records/);
  assert.deepEqual(await can(),canBefore,'a guarded failure changes no permission');
  assert.deepEqual(await fingerprint(),before);
  console.log('PASS the guard cancels everything if the run touches a single data row');

  const run1=(await pg.exec(await file('sns-r122-harden.sql'))).at(-1).rows;
  const run2=(await pg.exec(await file('sns-r122-harden.sql'))).at(-1).rows;
  assert.deepEqual(run1.map(r=>r['النتيجة']),['اتقفل','اتقفل (والنسخ زي ما هي: 2)','اتقفلت','3']);
  assert.deepEqual(run2,run1,'running it twice is the same');
  const after=await can();
  assert.deepEqual([after.a_del,after.a_trunc,after.n_del,after.b_ins,after.b_ndel,after.f_anon,after.f_anon2],[false,false,false,false,false,false,false],'closed');
  assert.deepEqual([after.a_sel,after.a_upd,after.a_ins,after.b_sel,after.f_auth],[true,true,true,true,true],'everything the app uses stays open');
  assert.deepEqual(await fingerprint(),before,'not one data row changed (fabric shop, backups, members, subscriptions)');
  // صاحب المحل لسه بيقرا ويعدّل اسم محله؛ مسح المحل مرفوض
  await asActor(pg,ids.owner,async tx=>{
    assert.equal((await tx.query('select count(*)::int n from public.orgs where id=$1',[ids.mainShop])).rows[0].n,1);
    await tx.query("update public.orgs set name=name where id=$1",[ids.mainShop]);
    assert.equal((await tx.query('select count(*)::int n from public.admin_list_orgs()')).rows[0].n>=1,true,'the admin still lists shops');
  });
  await assert.rejects(asActor(pg,ids.owner,tx=>tx.query('delete from public.orgs where id=$1',[ids.mainShop])),/permission denied/);
  await assert.rejects(asActor(pg,ids.owner,tx=>tx.query("insert into public.v2_backups(user_id,data) values ($1,'{}')",[ids.owner])),/permission denied/);
  await assert.rejects(pg.transaction(async tx=>{await tx.exec('set local role anon');await tx.query('select * from public.admin_list_orgs()');}),/permission denied/);
  assert.deepEqual(await fingerprint(),before);
  console.log('PASS install (twice): shop deletion from outside the app, writing old backups and anonymous admin functions are closed; the owner still reads and edits the shop, the admin still lists shops; not one data row changed');

  await pg.exec(await file('sns-r122-harden-rollback.sql'));
  const back=await can();
  assert.deepEqual([back.a_del,back.n_del,back.b_ins,back.f_anon],[true,true,true,true],'rollback restores the old permissions');
  assert.deepEqual(await fingerprint(),before);
  await pg.exec(await file('sns-r122-harden.sql'));assert.equal((await can()).a_del,false);
  console.log('PASS rollback restores the permissions without touching data; installing again works');
}finally{await pg.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
