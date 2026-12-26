// r119 — تنضيف الخادم: يفضل محل الأقمشة بس.
// على PGlite بجداول شبه Supabase (auth.users بعمود محسوب، identities، sessions، جداول قديمة بالحساب، جداول مربوطة ببعض من غير cascade)
// وتريجرات الحماية الحقيقية: الفحص بيوضّح القرار لكل محل وحساب؛ التنفيذ بيوقف لو محل اتشغّل قريب أو محل الأقمشة مش موجود
// (ومن غير ما يغيّر حاجة)؛ التنفيذ (مرتين) بيمسح المحلات التانية وحساباتها، ومحل الأقمشة بايت بايت زي ما هو، والأدمن
// ومراجع الاشتراكات وأعضاء محل الأقمشة وأي حساب ليه سطر جوه محل الأقمشة بيفضلوا، والتريجرات بترجع زي ما كانت؛
// والرجوع (مرتين) بيرجّع الخادم زي ما كان بالظبط، والتنفيذ تاني بعده شغال. وفي الآخر «كشف حالة الخادم» بيطلع صح.
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const plain=v=>JSON.parse(JSON.stringify(v));
const U={admin:'a0000000-0000-4000-8000-0000000000a1',z1:'a0000000-0000-4000-8000-0000000000b1',z2:'a0000000-0000-4000-8000-0000000000b2',
  f1:'a0000000-0000-4000-8000-0000000000c1',loner:'a0000000-0000-4000-8000-0000000000d1',r1:'a0000000-0000-4000-8000-0000000000e1'};
const O={zekra:'b0000000-0000-4000-8000-0000000000b0',admin:'b0000000-0000-4000-8000-0000000000a0',former:'b0000000-0000-4000-8000-0000000000c0'};
(async()=>{const pg=await createAccountingDatabase();const apps=[];try{
  const file=async f=>(await fs.readFile('supabase/'+f,'utf8')).replaceAll('b1d7362e-d030-4ace-96b3-6985b2af8d18',ids.mainShop);
  // ── خادم شبه الحقيقي ──
  await pg.exec(`
    create table auth.users(id uuid primary key, email text, encrypted_password text, email_confirmed_at timestamptz,
      confirmed_at timestamptz generated always as (email_confirmed_at) stored, created_at timestamptz not null default now()-interval '60 days');
    create table auth.identities(id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
      identity_data jsonb, email text generated always as (lower(identity_data->>'email')) stored);
    create table auth.sessions(id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade);`);
  const people=[[ids.owner,'esmaailbadran01@gmail.com'],[ids.accountant,'acc@x.test'],[ids.cashier,'cashier@x.test'],[ids.secondCashier,'c2@x.test'],
    [ids.stockkeeper,'sk@x.test'],[ids.otherOwner,'selemayman11@gmail.com'],[U.admin,'SelemAyman923@gmail.com'],[U.z1,'zekra@x.test'],[U.z2,'tamara@x.test'],
    [U.f1,'emad@x.test'],[U.loner,'loner@x.test'],[U.r1,'reviewer@x.test']];
  for(const [id,email] of people){
    await pg.query("insert into auth.users(id,email,encrypted_password,email_confirmed_at) values ($1,$2,'$2a$hash-'||$2,now()-interval '50 days')",[id,email]);
    await pg.query("insert into auth.identities(user_id,identity_data) values ($1,jsonb_build_object('email',$2::text))",[id,email]);
    await pg.query('insert into auth.sessions(user_id) values ($1)',[id]);
  }
  await pg.exec(`
    alter table public.orgs add foreign key (owner_id) references auth.users(id);
    alter table public.org_members add foreign key (user_id) references auth.users(id) on delete cascade;
    alter table public.v2_records add foreign key (user_id) references auth.users(id) on delete set null;
    insert into public.orgs(id,owner_id,name) values ('${O.zekra}','${U.z1}','zekra-coffe'),('${O.admin}','${U.admin}','خدمات'),('${O.former}','${U.f1}','emad');
    insert into public.org_members values ('${O.zekra}','${U.z1}','manager',null),('${O.zekra}','${U.z2}','cashier','main'),
      ('${O.zekra}','${ids.cashier}','cashier','main'),('${O.zekra}','${U.r1}','cashier','main'),('${O.admin}','${U.admin}','manager',null),('${O.former}','${U.f1}','manager',null);
    insert into public.subscriptions values ('${O.zekra}','trial','active','2027-01-01'),('${O.admin}','trial','active','2027-01-01'),('${O.former}','trial','expired','2026-11-01');
    create table public.sns_billing_reviewers(user_id uuid primary key references auth.users(id) on delete cascade);
    insert into public.sns_billing_reviewers values ('${U.r1}');
    -- جداول قديمة بالحساب
    create table public.v2_backups(id bigserial primary key, user_id uuid references auth.users(id) on delete cascade, data jsonb);
    insert into public.v2_backups(user_id,data) values ('${ids.owner}','{"keep":1}'),('${U.z1}','{"z":1}'),('${ids.otherOwner}','{"o":1}');
    create table public.app_data(user_id text, data jsonb);
    insert into public.app_data values ('${U.z2}','{"legacy":1}'),('${ids.owner}','{"legacy":"keep"}');
    -- جداول مربوطة ببعض من غير cascade (الأب قبل الابن في الترتيب عشان المسح يحتاج لفتين)
    create table public.sns_a_reviews(id serial primary key, org_id uuid not null references public.orgs(id), ref text);
    create table public.sns_b_lines(id serial primary key, review_id int not null references public.sns_a_reviews(id), org_id uuid not null references public.orgs(id));
    insert into public.sns_a_reviews(org_id,ref) values ('${O.zekra}','IP-1'),('${ids.mainShop}','IP-KEEP');
    insert into public.sns_b_lines(review_id,org_id) values (1,'${O.zekra}'),(2,'${ids.mainShop}');`);
  // بيانات المحلات التانية (قديمة)
  for(const [org,user,n] of [[O.zekra,U.z1,4],[O.admin,U.admin,3],[O.former,U.f1,2],[ids.otherShop,ids.otherOwner,2]]){
    for(let i=0;i<n;i++)await pg.query("insert into public.v2_records(org_id,user_id,kind,local_id,data,updated_at) values ($1,$2,'customers',$3,$4,now()-interval '10 days')",
      [org,user,'c'+i,JSON.stringify({id:'c'+i,name:'عميل '+i})]);
    await pg.query("insert into public.v2_settings(user_id,org_id,data,updated_at) values ($1,$2,'{\"settings\":{}}',now()-interval '10 days')",[user,org]);
  }
  await pg.query("insert into public.v2_settings(user_id,org_id,data) values ($1,null,'{\"legacy\":true}')",[U.z2]);
  await pg.query("insert into public.sns_sync_batches(org_id,id,actor,request_hash,created_at) values ($1,gen_random_uuid(),$2,'h',now()-interval '9 days')",[O.zekra,U.z1]);
  await pg.query("insert into public.sns_org_backups(org_id,day,data) values ($1,'2026-12-10','{\"z\":1}')",[O.zekra]);
  // التريجرات الحقيقية
  for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  await pg.exec(await fs.readFile('tools/fixtures/stock-reservations.sql.reference','utf8'));
  await pg.exec(await fs.readFile('supabase/sns-r75-stock-integrity.sql','utf8'));
  // محل الأقمشة: بيانات حقيقية من البرنامج
  const app=createShopApp(pg,ids.owner,'manager');apps.push(app);app.day('2026-12-21');app.online(true);
  app.call(()=>{snsSetActivity('upholstery');db.branches=[{id:'main',name:'الفرع الرئيسي'},{id:'home',name:'مخزن البيت'}];
    db.products=[{id:'roll',name:'قطيفة',cat:'أقمشة',unit:'متر',qty:30,bq:{main:20,home:10},cost:80,price:140}];
    db.customers.push({id:'w1',name:'ورشة الأمل',phone:'01000000001',balance:0});_rebuildProdIdx();});
  await app.sync();
  // سطر قديم في محل الأقمشة من حساب كان عضو زمان (emad) → الحساب ده لازم يفضل
  await pg.query("insert into public.sns_org_backups(org_id,day,data) values ($1,'2026-12-20','{\"keep\":1}')",[ids.mainShop]);
  await pg.query("update public.v2_records set user_id=$1 where org_id=$2 and kind='customers' and local_id='w1'",[U.f1,ids.mainShop]);

  // ── أدوات المقارنة ──
  const tables=async()=>(await pg.query(`select n.nspname||'.'||c.relname t from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where c.relkind='r' and n.nspname in ('public','auth') and c.relname not like 'sns_r119_%' order by 1`)).rows.map(r=>r.t);
  const everything=async()=>{const out={};for(const t of await tables())out[t]=(await pg.query(`select coalesce(jsonb_agg(to_jsonb(x) order by to_jsonb(x)::text),'[]') j from ${t} x`)).rows[0].j;return out;};
  const keepOnly=async()=>{const out={};for(const t of await tables()){
    const hasOrg=(await pg.query(`select 1 from information_schema.columns where table_schema||'.'||table_name=$1 and column_name='org_id'`,[t])).rows.length;
    if(hasOrg)out[t]=(await pg.query(`select coalesce(jsonb_agg(to_jsonb(x) order by to_jsonb(x)::text),'[]') j from ${t} x where org_id=$1`,[ids.mainShop])).rows[0].j;}return out;};
  const triggers=async()=>plain((await pg.query("select tgrelid::regclass::text t,tgname,tgenabled from pg_trigger where not tgisinternal order by 1,2")).rows);
  // محل الأدمن اتشغّل امبارح (زي الحقيقة): لازم يتمسح عادي
  await pg.query("update public.v2_records set updated_at=now()-interval '1 day' where org_id=$1",[O.admin]);
  const before=await everything(),keepBefore=await keepOnly(),trigBefore=await triggers();
  assert.ok(trigBefore.length>5,'real protection triggers are installed');

  // ── الفحص ──
  const pre=plain((await pg.query(await file('sns-r119-cleanup-preflight.sql'))).rows);
  const decision=(type,name)=>pre.find(r=>r['النوع']===type&&r['الاسم']===name)?.['القرار'];
  assert.equal(decision('محل','esmaailbadran01@gmail.com'),'هيفضل (محل الأقمشة)');
  assert.equal(pre.filter(r=>r['النوع']==='محل'&&/^هيفضل/.test(r['القرار'])).length,1);
  assert.equal(decision('محل','zekra@x.test'),'هيتمسح');
  assert.match(decision('محل','SelemAyman923@gmail.com'),/^هيتمسح \(محل الأدمن/,'the admin test shop is deleted even if used lately');
  assert.equal(decision('حساب','zekra@x.test'),'هيتمسح');
  assert.match(decision('حساب','SelemAyman923@gmail.com'),/أدمن النظام/);
  assert.match(decision('حساب','cashier@x.test'),/في محل الأقمشة/);
  assert.match(decision('حساب','reviewer@x.test'),/مراجع اشتراكات/);
  assert.match(decision('حساب من غير محل','loner@x.test'),/هيفضل/);
  assert.match(pre.find(r=>r['النوع']==='جدول'&&r['الاسم']==='public.v2_records')['التفاصيل'],/^11 صف/);
  assert.deepEqual(await everything(),before,'the preflight changes nothing');
  console.log('PASS preflight: every shop and account with its decision (fabric shop kept; admin, reviewer and fabric staff kept), rows per table, changes nothing');

  // ── الحمايات ──
  await pg.query("update public.v2_records set updated_at=now() where org_id=$1 and local_id='c0'",[O.zekra]);
  await assert.rejects(pg.exec(await file('sns-r119-cleanup.sql')),/SNS_SHOP_STILL_ACTIVE: [^:]*: zekra@x.test —/);
  await pg.query("update public.v2_records set updated_at=$2 where org_id=$1 and local_id='c0'",[O.zekra,before['public.v2_records'].find(r=>r.org_id===O.zekra&&r.local_id==='c0').updated_at]);
  const wrongOwner=(await file('sns-r119-cleanup.sql')).replace('esmaailbadran01@gmail.com','someone@else.test');
  await assert.rejects(pg.exec(wrongOwner),/SNS_KEEP_SHOP_MISSING/);
  assert.deepEqual(await everything(),before,'a stopped run changes nothing');
  console.log('PASS a shop used in the last 3 days, or a missing fabric shop owner, stops everything with nothing deleted');

  // ── التنفيذ مرتين ──
  await pg.exec(await file('sns-r119-cleanup.sql'));
  const second=plain((await pg.exec(await file('sns-r119-cleanup.sql'))).at(-1).rows);
  assert.deepEqual((await pg.query('select id from public.orgs')).rows.map(r=>r.id),[ids.mainShop]);
  assert.deepEqual(await keepOnly(),keepBefore,'the fabric shop is byte-for-byte the same');
  const emails=(await pg.query('select email from auth.users order by 1')).rows.map(r=>r.email);
  assert.deepEqual(emails,['SelemAyman923@gmail.com','acc@x.test','c2@x.test','cashier@x.test','emad@x.test','esmaailbadran01@gmail.com','loner@x.test','reviewer@x.test','sk@x.test']);
  assert.equal((await pg.query('select count(*)::int n from auth.identities')).rows[0].n,9,'identities of deleted accounts are gone');
  assert.equal((await pg.query('select count(*)::int n from auth.sessions')).rows[0].n,9);
  assert.deepEqual((await pg.query('select data from public.v2_backups')).rows.map(r=>r.data),[{keep:1}]);
  assert.deepEqual((await pg.query('select data from public.app_data')).rows.map(r=>r.data),[{legacy:'keep'}]);
  assert.equal((await pg.query('select count(*)::int n from public.v2_settings where org_id is null')).rows[0].n,0,'orphan legacy settings removed');
  assert.deepEqual((await pg.query('select ref from public.sns_a_reviews')).rows.map(r=>r.ref),['IP-KEEP']);
  assert.equal((await pg.query("select user_id from public.v2_records where local_id='w1'")).rows[0].user_id,U.f1,'a former member referenced in the fabric shop is kept');
  assert.deepEqual(await triggers(),trigBefore,'every protection trigger is back exactly as it was');
  assert.equal((await pg.query("select has_table_privilege('authenticated','public.sns_r119_deleted_shops','SELECT') a, has_table_privilege('anon','public.sns_r119_deleted_shops','SELECT') b")).rows[0].a,false);
  assert.deepEqual(second.map(r=>r['البند']),['المحلات الباقية (بإيميل صاحبها)','الحسابات الباقية','سطور في الأرشيف']);
  assert.equal(second[0]['النتيجة'],'esmaailbadran01@gmail.com');
  assert.equal(second[1]['النتيجة'],'9');
  console.log('PASS cleanup (twice): 4 shops and 4 accounts removed with all their rows (two-pass delete for linked tables, legacy per-account tables, identities, sessions); the fabric shop is unchanged; admin, reviewer, fabric staff and a former member kept; triggers restored');

  // ── الرجوع مرتين ──
  await pg.exec(await file('sns-r119-cleanup-rollback.sql'));await pg.exec(await file('sns-r119-cleanup-rollback.sql'));
  const after=await everything();
  for(const t of Object.keys(before))if(t!=='auth.sessions')assert.deepEqual(after[t],before[t],t+' restored exactly');
  assert.equal(after['auth.sessions'].length,9,'restored accounts simply sign in again (old sessions are not brought back)');
  assert.deepEqual(await triggers(),trigBefore);
  console.log('PASS rollback (twice) restores every shop, account (same password hash, computed columns), identity and legacy row exactly (they sign in again); triggers as they were');

  await pg.exec(await file('sns-r119-cleanup.sql'));
  assert.deepEqual((await pg.query('select id from public.orgs')).rows.map(r=>r.id),[ids.mainShop]);
  assert.deepEqual(await keepOnly(),keepBefore);
  app.call(()=>{findProduct('roll').price=150;});await app.sync();
  assert.equal((await pg.query("select (data->>'price')::int p from public.v2_records where org_id=$1 and local_id='roll'",[ids.mainShop])).rows[0].p,150);
  console.log('PASS cleanup again after rollback works, and the fabric shop app keeps syncing');

  // بعد أسبوع: مسح الأرشيف نهائيًا، والرجوع بعده مابيعملش حاجة
  await pg.exec(await file('sns-r119-cleanup-forget.sql'));await pg.exec(await file('sns-r119-cleanup-forget.sql'));
  await pg.exec(await file('sns-r119-cleanup-rollback.sql'));
  assert.deepEqual((await pg.query('select id from public.orgs')).rows.map(r=>r.id),[ids.mainShop]);
  assert.deepEqual(await keepOnly(),{...keepBefore,'public.v2_records':(await keepOnly())['public.v2_records'],'public.v2_settings':(await keepOnly())['public.v2_settings'],'public.sns_sync_batches':(await keepOnly())['public.sns_sync_batches']});
  console.log('PASS forgetting the archive (twice) leaves the fabric shop alone; rollback after it does nothing');

  // ── كشف حالة الخادم ──
  await pg.exec(`create schema cron;
    create table cron.job(jobid bigserial primary key, jobname text, schedule text, command text, active boolean default true);
    create table cron.job_run_details(jobid bigint, runid bigserial, status text, return_message text, start_time timestamptz, end_time timestamptz);
    insert into cron.job(jobname,schedule,command) values ('sns-daily-backup','0 2 * * *','select public.sns_backup_all_shops()');
    insert into cron.job_run_details(jobid,status,return_message,start_time) values (1,'succeeded','1 row',now()-interval '3 hours');`);
  await pg.query("insert into public.sns_org_backups(org_id,day,data) values ($1,(now() at time zone 'Africa/Cairo')::date,'{}') on conflict do nothing",[ids.mainShop]);
  await pg.exec('grant execute on function public.v2_apply_changes(uuid,jsonb,uuid[],jsonb) to authenticated');
  const health=async()=>Object.fromEntries(plain((await pg.query(await file('sns-health-check.sql'))).rows).map(r=>[r['الفحص'],[r['الحالة'],r['التفاصيل']]]));
  let h=await health();
  assert.equal(h['أخطاء بتخلّي الخادم يعيد الطلب لوحده'][0],'تمام');
  assert.equal(h['مهمة النسخ اليومي (4 الفجر)'][0],'تمام');
  assert.equal(h['آخر نسخة احتياطية: esmaailbadran01@gmail.com'][0],'تمام');
  assert.equal(h['مهام مجدولة تانية'][0],'تمام');
  assert.equal(h['الطرق القديمة للكتابة مقفولة'][0],'انتبه','an old path opened on purpose is flagged');
  assert.match(h['عدد المحلات والحسابات'][1],/^1 محل، 9 حساب/);
  assert.ok(h['طلبات شغالة على الخادم دلوقتي']&&h['حجم قاعدة البيانات']&&h['الاتصالات بقاعدة البيانات']&&h['آخر مزامنة ناجحة: esmaailbadran01@gmail.com']&&h['الاشتراك: esmaailbadran01@gmail.com']);
  await pg.exec(await fs.readFile('supabase/sns-r119-close-old-paths.sql','utf8'));
  await pg.exec(`create function public.sns_probe_retry() returns void language plpgsql as $$ begin raise exception 'X' using errcode = '40001'; end $$;
    insert into cron.job(jobname,schedule,command) values ('fatorty-daily-backup','0 2 * * *','select net.http_post()');
    insert into cron.job_run_details(jobid,status,return_message,start_time) values (1,'failed','timeout',now());`);
  h=await health();
  assert.equal(h['الطرق القديمة للكتابة مقفولة'][0],'تمام');
  assert.deepEqual(h['أخطاء بتخلّي الخادم يعيد الطلب لوحده'],['انتبه','دوال لسه فيها 40001: sns_probe_retry — شغّل sns-r119-stop-retry.sql']);
  assert.equal(h['مهمة النسخ اليومي (4 الفجر)'][0],'انتبه');
  assert.match(h['مهام مجدولة تانية'][1],/fatorty-daily-backup/);
  console.log('PASS health check (read only, one result): stuck requests, retry errors, connections, last sync, backups, backup job and its last run, extra jobs, old paths, exposed tables, subscriptions, size, counts — and it flags each problem');
  for(const x of apps)assert.deepEqual(x.errors,[]);
}finally{for(const x of apps)x.close();await pg.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
