// r119 — الإعادة اللانهائية: أي خطأ بالكود 40001 بيخلّي PostgREST يعيد الطلب للأبد (اتأكدت من Supabase).
// على PGlite بالدوال الحقيقية: الفحص بيلاقيها، والتصليح (مرتين) بيخليها P0001 بنفس الرسالة، وتعارض حقيقي بين جهازين
// بيوصل للبرنامج «تعارض» زي الأول ويوقف المزامنة للمراجعة، والرجوع بيرجّع التعريفات بالظبط.
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
(async()=>{
  const pg=await createAccountingDatabase();const apps=[];
  try{
    // ملفات المشروع اتصلّحت في ١١٩، فبنرجّع هنا شكل الخادم الحقيقي قبل التصليح (40001) عشان نختبر ملف التصليح عليه
    const asProduction=sql=>sql.replace(/errcode(\s*)=(\s*)'P0001'/gi,"errcode$1=$2'40001'");
    for(const f of ['org-sync-staging.sql','sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(asProduction(await fs.readFile('supabase/'+f,'utf8')));
    const file=f=>fs.readFile('supabase/'+f,'utf8');
    const list=async()=>(await pg.query(await file('sns-r119-stop-retry-preflight.sql'))).rows.map(r=>r.function_name).sort();
    const before=await list();
    assert.ok(before.some(f=>/sns_apply_changes_checked/.test(f)),JSON.stringify(before));
    assert.ok(before.some(f=>/sns_apply_party_balances/.test(f)));
    const defs=async()=>Object.fromEntries((await pg.query("select p.oid::regprocedure::text f, pg_get_functiondef(p.oid) d from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname = any($1)",
      [before.map(f=>f.replace(/\(.*$/,'').replace(/^public\./,''))])).rows.map(r=>[r.f,r.d]));
    const original=await defs();
    await pg.exec(await file('sns-r119-stop-retry.sql'));await pg.exec(await file('sns-r119-stop-retry.sql'));
    assert.deepEqual(await list(),[],'no function raises 40001 anymore');
    for(const [f,d] of Object.entries(await defs()))assert.equal(d,original[f].replace(/errcode(\s*)=(\s*)'40001'/gi,"errcode$1=$2'P0001'"),f+' changed only in the error code');
    console.log(`PASS the fix (installed twice) changes only the error code in ${before.length} functions: ${before.map(f=>f.replace(/\(.*/,'').replace('public.','')).join(', ')}`);

    // تعارض حقيقي: جهازين غيّروا نفس الصنف — التاني بياخد «تعارض» بكود عادي ويقف للمراجعة (مش بيتعاد)
    const day=(await pg.query('select current_date::text d')).rows[0].d;
    const a=createShopApp(pg,ids.owner,'manager'),b=createShopApp(pg,ids.owner,'manager');apps.push(a,b);
    for(const x of [a,b]){x.day(day);x.online(true);}
    a.call(()=>{db.branches=[{id:'main',name:'الفرع الرئيسي'}];db.products.push({id:'gl',name:'غرا',unit:'علبة',qty:0,bq:{main:0},cost:45,price:70});_rebuildProdIdx();});
    await a.sync();await b.evalJs('pullV2()');
    a.call(()=>{findProduct('gl').name='غرا تنجيد أصلي';});await a.sync();
    b.call(()=>{findProduct('gl').name='غرا تنجيد تركي';});
    const err=await b.evalJs(`(async()=>{const batch=null;try{await syncV2();return 'ok';}catch(e){return JSON.stringify({code:e.code,message:e.message});}})()`);
    assert.deepEqual(JSON.parse(err),{code:'P0001',message:'SNS_SYNC_CONFLICT'});
    await b.evalJs('save()');
    assert.equal(b.call(()=>V2_CONFLICT_ORG===CURRENT_ORG),true,'the device stops and asks for review, as before');
    console.log('PASS a real conflict between two devices reaches the app as SNS_SYNC_CONFLICT (code P0001): the device stops for review instead of the server retrying forever');

    await pg.exec(await file('sns-r119-stop-retry-rollback.sql'));await pg.exec(await file('sns-r119-stop-retry-rollback.sql'));
    assert.deepEqual(await list(),before);assert.deepEqual(await defs(),original);
    await pg.exec(await file('sns-r119-stop-retry.sql'));assert.deepEqual(await list(),[]);
    console.log('PASS rollback (twice) restores every definition exactly; installing again fixes again');
  }finally{for(const x of apps)try{x.close();}catch(_){}}
})().catch(e=>{console.error(e);process.exit(1);});
