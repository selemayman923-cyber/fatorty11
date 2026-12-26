// r119 — قفل طرق الكتابة القديمة (v2_apply_changes والكتابة المباشرة في الجداول) على PGlite:
// preflight، وتثبيت مرتين، والنسخة الحالية بتزامن عادي بعده، والطريق القديم بيترفض، وrollback مرتين بيرجّع الصلاحيات بالظبط.
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const {ids,createAccountingDatabase,asActor}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const plain=v=>JSON.parse(JSON.stringify(v));
(async()=>{
  const pg=await createAccountingDatabase();const apps=[];
  try{
    for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
    await pg.exec(await fs.readFile('tools/fixtures/stock-reservations.sql.reference','utf8'));
    await pg.exec(await fs.readFile('supabase/sns-r75-stock-integrity.sql','utf8'));
    await pg.exec(await fs.readFile('supabase/sns-r117-cairo-date.sql','utf8'));
    // الخادم زي الإنتاج: الدالة القديمة لسه مفتوحة، والجداول بتقبل كتابة مباشرة، وفيه جدول النسخ القديم
    await pg.exec(`drop function if exists public.v2_apply_changes(uuid,jsonb,uuid[],jsonb);
      create function public.v2_apply_changes(p_org uuid,p_upserts jsonb,p_delete_ids uuid[],p_settings jsonb) returns jsonb
        language plpgsql security definer set search_path=public as $$ begin
        insert into public.v2_records(org_id,user_id,kind,local_id,data) select p_org,auth.uid(),x->>'kind',x->>'local_id',x->'data' from jsonb_array_elements(p_upserts) x
        on conflict (org_id,kind,local_id) where org_id is not null do update set data=excluded.data,updated_at=now(); return '{}'::jsonb; end $$;
      grant execute on function public.v2_apply_changes(uuid,jsonb,uuid[],jsonb) to authenticated;
      grant insert, update, delete on public.v2_records, public.v2_settings to authenticated;
      create table if not exists public.v2_backups(id bigserial primary key,user_id uuid,day text,data jsonb,created_at timestamptz default now());
      grant insert on public.v2_backups to authenticated;`);
    const preflight=async()=>Object.fromEntries((await pg.query(await fs.readFile('supabase/sns-r119-preflight.sql','utf8'))).rows.map(r=>[r.check_name,r.ok]));
    const must=pf=>{for(const [k,v] of Object.entries(pf))if(!k.startsWith('معلومة'))assert.equal(v,true,'preflight: '+k);};
    let pf=await preflight();must(pf);
    assert.equal(pf['معلومة: old function v2_apply_changes still callable by app users'],true);
    assert.equal(pf['معلومة: app users can still write the tables directly'],true);
    const oldWrite=()=>asActor(pg,ids.owner,tx=>tx.query(`select public.v2_apply_changes($1::uuid,$2::jsonb,'{}'::uuid[],null)`,
      [ids.mainShop,JSON.stringify([{kind:'customers',local_id:'old1',data:{id:'old1',name:'عميل من النسخة القديمة',balance:0}}])])).then(()=>'ok',e=>e.message);
    const directWrite=()=>asActor(pg,ids.owner,tx=>tx.query(`insert into public.v2_records(org_id,user_id,kind,local_id,data) values ($1,$2,'products','old2','{"id":"old2"}')`,[ids.mainShop,ids.owner])).then(()=>'ok',e=>e.message);
    const ow=await oldWrite();assert.equal(ow,'ok','before: '+ow);const dw0=await directWrite();
    console.log('PASS before r119: the old function writes straight into the shop (a customer went in without the checked sync or its batch log)');

    const install=async()=>pg.exec(await fs.readFile('supabase/sns-r119-close-old-paths.sql','utf8'));
    await install();await install();
    pf=await preflight();must(pf);
    assert.equal(pf['معلومة: old function v2_apply_changes still callable by app users'],false);
    assert.equal(pf['معلومة: app users can still write the tables directly'],false);
    assert.equal(pf['معلومة: r119 already installed'],true);
    assert.match(await oldWrite(),/permission denied/);assert.match(await directWrite(),/permission denied/);
    console.log('PASS after installing twice: the old function and direct table writes are refused (permission denied)');

    // النسخة الحالية شغالة عادي بعد القفل: مزامنة مفحوصة + قيد أرصدة على الخادم
    const o=createShopApp(pg,ids.owner,'manager');apps.push(o);o.day((await pg.query('select current_date::text d')).rows[0].d);o.online(true);
    o.call(()=>{db.branches=[{id:'main',name:'الفرع الرئيسي'}];db.products.push({id:'gl',name:'غرا تنجيد',unit:'علبة',qty:0,bq:{main:0},cost:45,price:70});
      db.customers=[{id:'w1',name:'ورشة الأمل',phone:'01100000001',balance:0}];_rebuildProdIdx();_rebuildCustIdx();});
    await o.sync();
    const r=await o.evalJs(`snsPartyBalancesRpc({p_org:CURRENT_ORG,p_kind:'customers',p_reference:'R119',p_mode:'opening',p_counterpart:null,
      p_rows:[{id:'w1',due:300,credit:0,expected:0,expectedRef:''}]}).then(r=>(r.error&&r.error.message)||'ok')`);
    assert.equal(r,'ok');await o.sync();
    const srv=plain((await pg.query("select local_id,data->>'balance' b from public.v2_records where org_id=$1 and kind in ('customers','products') order by local_id",[ids.mainShop])).rows);
    assert.ok(srv.some(x=>x.local_id==='gl')&&srv.some(x=>x.local_id==='w1'&&+x.b===300),JSON.stringify(srv));
    console.log('PASS the current app still syncs (checked sync) and posts balances (sns_apply_party_balances) after the lock');

    const rollback=async()=>pg.exec(await fs.readFile('supabase/sns-r119-rollback.sql','utf8'));
    await rollback();await rollback();
    assert.equal(await oldWrite(),'ok');assert.equal(await directWrite(),dw0,'direct writes back to exactly what they were');
    const backup=plain((await pg.query('select object,role,privilege from public.sns_r119_grant_backup order by 1,2,3')).rows);
    assert.deepEqual(backup.map(x=>x.object+':'+x.role+':'+x.privilege).filter(x=>/authenticated/.test(x)).sort(),
      ['public.v2_apply_changes(uuid, jsonb, uuid[], jsonb):authenticated:EXECUTE','public.v2_backups:authenticated:INSERT',
       'public.v2_records:authenticated:DELETE','public.v2_records:authenticated:INSERT','public.v2_records:authenticated:UPDATE',
       'public.v2_settings:authenticated:DELETE','public.v2_settings:authenticated:INSERT','public.v2_settings:authenticated:UPDATE']);
    await install();assert.match(await oldWrite(),/permission denied/);
    console.log('PASS rollback (twice) restores exactly the saved permissions; installing again locks again');
    for(const a of apps)assert.deepEqual(a.errors,[]);
  }finally{for(const a of apps)try{a.close();}catch(_){}}
})().catch(e=>{console.error(e);process.exit(1);});
