// r109: تعديل مدة الاشتراك من لوحة الأدمن بيوصل فعلًا للمحل.
// الخادم الحقيقي (sns-manual-billing + sns-r109) على PGlite، وتطبيق المحل الحقيقي (index.html) في jsdom.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises'),path=require('node:path');
const {ids,createAccountingDatabase,asActor}=require('./accounting-postgres-fixture');
const {createShopApp}=require('./shop-app-fixture');

const reviewer='20000000-0000-4000-8000-000000000099';
const sql=name=>fs.readFile(path.join(__dirname,'..','supabase',name),'utf8');
const as=(db,actor,text,params)=>asActor(db,actor,tx=>tx.query(text,params));
const adjust=(db,actor,args)=>as(db,actor,
  'select public.sns_admin_subscription_days($1,$2,$3,$4,$5,$6,$7) as r',
  [args.org,args.mode,args.days,args.reason??null,args.expected??null,args.status??null,args.at??null]).then(({rows})=>rows[0].r);
const preview=(db,org,mode,days)=>adjust(db,reviewer,{org,mode,days});
const save=async(db,org,mode,days,reason)=>{
  const p=await preview(db,org,mode,days);
  return adjust(db,reviewer,{org,mode,days,reason,expected:p.previous_expiry,status:p.status,at:p.preview_at});
};
const expiryOf=async(db,org)=>(await db.query('select expires_at from public.subscriptions where org_id=$1',[org])).rows[0].expires_at;
const DAY=86400000;

(async()=>{
  const db=await createAccountingDatabase();
  const apps=[];
  try{
    await db.exec(`create table auth.users (id uuid primary key);`);
    await db.query('insert into auth.users values ($1)',[reviewer]);
    await db.exec(await sql('sns-manual-billing.sql'));
    await db.query('insert into public.sns_billing_reviewers values ($1)',[reviewer]);

    // preflight قراءة بس، وكل السطور ok
    const pre=(await db.query(await sql('sns-r109-preflight.sql'))).rows;
    for(const row of pre.filter(r=>!r.check_name.startsWith('معلومة')))assert.equal(row.ok,true,row.check_name);
    assert.equal(pre.find(r=>r.check_name.startsWith('معلومة')).ok,false);

    const install=await sql('sns-r109-admin-subscription-days.sql');
    await db.exec(install);await db.exec(install);   // بيتشغل مرتين من غير مشاكل
    assert.equal((await db.query(await sql('sns-r109-preflight.sql'))).rows.find(r=>r.check_name.startsWith('معلومة')).ok,true);

    // صلاحيات: أي حد مش مراجع اشتراكات مرفوض، وحتى صاحب المحل
    for(const actor of [ids.owner,ids.cashier,ids.otherOwner]){
      await assert.rejects(adjust(db,actor,{org:ids.mainShop,mode:'add',days:10}),/SNS_BILLING_FORBIDDEN/);
      await assert.rejects(as(db,actor,'select * from public.sns_admin_subscription_log(null,10)'),/SNS_BILLING_FORBIDDEN/);
      await assert.rejects(as(db,actor,'select * from public.sns_subscription_adjustments'),/permission denied/);
      await assert.rejects(as(db,actor,"update public.subscriptions set expires_at=now()+interval '9 years' where org_id=$1",[ids.mainShop]),/permission denied/);
    }
    // مدخلات غلط
    for(const bad of [{mode:'add',days:0},{mode:'add',days:3651},{mode:'x',days:5},{mode:'add',days:null}])
      await assert.rejects(adjust(db,reviewer,{org:ids.mainShop,...bad}),/SNS_BILLING_INVALID/);
    await assert.rejects(adjust(db,reviewer,{org:'10000000-0000-4000-8000-0000000000ff',mode:'add',days:5}),/SNS_BILLING_MISSING/);

    // المعاينة مابتغيّرش حاجة
    const start=await expiryOf(db,ids.mainShop);
    const p=await preview(db,ids.mainShop,'add',10);
    assert.equal(Date.parse(p.expires_at)-Date.parse(p.previous_expiry),10*DAY);
    assert.equal(p.saved,false);
    assert.equal((await expiryOf(db,ids.mainShop)).getTime(),start.getTime());
    // الحفظ من غير سبب مرفوض
    await assert.rejects(adjust(db,reviewer,{org:ids.mainShop,mode:'add',days:10,reason:'  ',expected:p.previous_expiry,status:p.status,at:p.preview_at}),/SNS_BILLING_INVALID/);

    // تطبيق المحل الحقيقي: نفس يوم الخادم
    const app=createShopApp(db,ids.owner,'manager');apps.push(app);
    app.day(new Date().toISOString().slice(0,10));app.online(true);
    assert.equal(await app.evalJs('loadSubscription({ensure:false})'),true);
    assert.equal(app.evalJs('snsSubscriptionLocked()'),false);
    const daysBefore=app.evalJs('subDaysLeft()');

    // 1) زيادة 10 أيام: الخادم + السجل + التطبيق بيعرف لوحده
    const added=await save(db,ids.mainShop,'add',10,'هدية تجديد');
    assert.equal(added.saved,true);
    assert.equal((await expiryOf(db,ids.mainShop)).getTime()-start.getTime(),10*DAY);
    assert.equal(await app.evalJs('snsRefreshSubscription("test")'),true);
    assert.equal(app.evalJs('subDaysLeft()'),daysBefore+10);
    assert.match(app.evalJs("document.getElementById('toast').textContent"),/اتمدّت/);

    // تعديل في نفس الوقت: معاينة قديمة بعد ما حد عدّل → رسالة رفض (P0001 مش 40001 عشان الخادم مايعيدش) ومفيش كتابة
    const stale=await preview(db,ids.mainShop,'add',5);
    await save(db,ids.mainShop,'add',1,'تعديل تاني من أدمن تاني');
    await assert.rejects(adjust(db,reviewer,{org:ids.mainShop,mode:'add',days:5,reason:'قديم',expected:stale.previous_expiry,status:stale.status,at:stale.preview_at}),
      error=>error.code==='P0001'&&/SNS_BILLING_CHANGED/.test(error.message));
    await assert.rejects(adjust(db,reviewer,{org:ids.mainShop,mode:'add',days:5,reason:'معاينة قديمة',expected:stale.previous_expiry,status:stale.status,
      at:new Date(Date.now()-3600*1000).toISOString()}),error=>error.code==='P0001'&&/SNS_BILLING_PREVIEW_STALE/.test(error.message));

    // 2) خصم أيام لحد ما الاشتراك يخلص: التطبيق بيتقفل والخادم بيرفض المزامنة
    const now=Date.now(),current=(await expiryOf(db,ids.mainShop)).getTime();
    const subtractDays=Math.ceil((current-now)/DAY)+3;
    const cut=await preview(db,ids.mainShop,'subtract',subtractDays);
    assert.equal(cut.expired,true);
    await save(db,ids.mainShop,'subtract',subtractDays,'استرداد');
    assert.ok((await expiryOf(db,ids.mainShop)).getTime()<Date.now());
    assert.equal(await app.evalJs('snsRefreshSubscription("test")'),true);
    assert.equal(app.evalJs('snsSubscriptionLocked()'),true);
    assert.ok(app.evalJs("!!document.getElementById('subLock')"));
    assert.match(app.evalJs("document.getElementById('toast').textContent"),/غير نشط/);
    // الخادم نفسه بيرفض أي مزامنة من المحل ده
    app.call(()=>{db.products=[{id:'z',name:'سوستة',qty:5,bq:{main:5},price:15,cost:8}];_rebuildProdIdx();});
    let syncError='';try{await app.evalJs('syncV2()');}catch(error){syncError=String(error.message||error);}
    const outbox=app.evalJs('snsReadOutbox()');
    assert.ok(syncError||outbox,'expired shop must not sync');
    const serverProducts=(await db.query("select count(*)::int as n from public.v2_records where org_id=$1 and kind='products'",[ids.mainShop])).rows[0].n;
    assert.equal(serverProducts,0);

    // 3) مدة جديدة 30 يوم من النهارده: القفل بيتشال والمزامنة بترجع
    const set=await save(db,ids.mainShop,'set',30,'تجديد شهر');
    const left=(Date.parse(set.expires_at)-Date.now())/DAY;
    assert.ok(left>29.9&&left<=30,String(left));
    assert.equal(await app.evalJs('snsRefreshSubscription("test")'),true);
    assert.equal(app.evalJs('snsSubscriptionLocked()'),false);
    assert.equal(app.evalJs("!!document.getElementById('subLock')"),false);
    assert.match(app.evalJs("document.getElementById('toast').textContent"),/اتفعّل/);
    await app.evalJs('syncV2()');
    assert.equal((await db.query("select count(*)::int as n from public.v2_records where org_id=$1 and kind='products'",[ids.mainShop])).rows[0].n,1);
    // مفيش تغيير = مفيش رسالة ولا إعادة رسم
    assert.equal(await app.evalJs('snsRefreshSubscription("test")'),false);

    // الحالة (موقوف) مابتتغيّرش بتعديل المدة
    await as(db,reviewer,'select public.sns_billing_stop($1,$2)',[ids.otherShop,'suspended']);
    const suspended=await save(db,ids.otherShop,'add',20,'تعويض');
    assert.equal(suspended.status,'suspended');
    assert.equal((await db.query('select status from public.subscriptions where org_id=$1',[ids.otherShop])).rows[0].status,'suspended');

    // السجل: كل التعديلات المحفوظة بالترتيب، ولمنشأة واحدة
    const log=(await as(db,reviewer,'select * from public.sns_admin_subscription_log(null,50)')).rows;
    assert.deepEqual(log.map(r=>[r.mode,r.days,r.reason]),[
      ['add',20,'تعويض'],['set',30,'تجديد شهر'],['subtract',subtractDays,'استرداد'],['add',1,'تعديل تاني من أدمن تاني'],['add',10,'هدية تجديد']]);
    assert.ok(log.every(r=>r.actor===reviewer&&r.new_expiry));
    assert.equal(log[0].shop,'Test shop');
    const one=(await as(db,reviewer,'select * from public.sns_admin_subscription_log($1,10)',[ids.otherShop])).rows;
    assert.deepEqual(one.map(r=>r.reason),['تعويض']);

    // الرجوع: الدوال بتتشال، والسجل بيفضل لأنه فيه بيانات، والتركيب تاني شغال
    await db.exec(await sql('sns-r109-rollback.sql'));
    await assert.rejects(preview(db,ids.mainShop,'add',1),/does not exist/);
    assert.equal((await db.query('select count(*)::int as n from public.sns_subscription_adjustments')).rows[0].n,5);
    await db.exec(install);
    assert.equal((await preview(db,ids.mainShop,'add',1)).saved,false);
    // سجل فاضي بيتشال مع الرجوع
    await db.query('delete from public.sns_subscription_adjustments');
    await db.exec(await sql('sns-r109-rollback.sql'));
    assert.equal((await db.query("select to_regclass('public.sns_subscription_adjustments') as t")).rows[0].t,null);
    await db.exec(install);

    for(const shop of apps)assert.deepEqual(shop.errors,[]);
    console.log('PASS admin subscription days: preflight ok, install twice, reviewers only, preview writes nothing, +10 days reach the open app, stale preview rejected (P0001, no server retry), subtracting past today locks the app and the server refuses sync, a new 30-day term unlocks it and sync resumes, status kept, log ordered per shop, rollback keeps a non-empty log and reinstall works');
  }finally{
    for(const shop of apps)shop.window.close();
    await db.close();
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
