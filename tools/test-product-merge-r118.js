// r118 — خريطة #20 «يدمج صنفين مكررين» على خادم حقيقي (PGlite).
// قبل r118: الدمج كان بيعدّل فواتير وحركات متسجّلة (الخادم بيرفض بـSNS_POSTED_INVOICE_IMMUTABLE والمزامنة بتقف)،
// وكان بيسيب تكلفة الصنف الباقي زي ما هي فقيمة المخزون بتنزل من غير قيد (700 بقت 640).
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const plain=v=>JSON.parse(JSON.stringify(v));
(async()=>{
  const pg=await createAccountingDatabase();const apps=[];
  try{
    for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
    await pg.exec(await fs.readFile('tools/fixtures/stock-reservations.sql.reference','utf8'));
    await pg.exec(await fs.readFile('supabase/sns-r75-stock-integrity.sql','utf8'));
    const o=createShopApp(pg,ids.owner,'manager');apps.push(o);o.day((await pg.query('select current_date::text d')).rows[0].d);o.online(true);
    const wait=async()=>{await o.evalJs('snsWaitForSync(CURRENT_ORG)');await o.sync();};
    o.call(()=>{snsSetActivity('upholstery');db.branches=[{id:'main',name:'الفرع الرئيسي'},{id:'home',name:'مخزن البيت'}];db.settings.activeBranch='main';
      db.products=[{id:'g1',name:'غرا تنجيد',unit:'علبة',qty:0,bq:{main:0},cost:40,price:70},{id:'g2',name:'غرا تنجيد',unit:'علبة',qty:0,bq:{main:0},cost:50,price:70}];
      db.cash=[{id:'open',type:'in',amount:5000,desc:'رصيد أول',date:today(),acct:'cash'}];_rebuildProdIdx();window.confirmBox=async()=>true;});
    await o.sync();
    o.call(()=>{for(const [id,q,b] of [['g1',10,'main'],['g2',3,'main'],['g2',4,'home']])fatWithSaleBranch({branch:b},()=>moveStock(id,q,'opening','رصيد أول','t'));});
    await wait();
    // بيعة كاش متسجّلة من النسخة التانية (g2) عشان يبقى فيه تاريخ ماينفعش يتعدّل
    o.call(()=>{go('pos');cart=[];posTap('g2');renderCart();const p=document.getElementById('posPay');p.value='cash';p.dispatchEvent(new Event('change',{bubbles:true}));posCheckout();try{closeModal();}catch(_){}});
    await wait();
    const sale=plain(o.call(()=>db.sales.at(-1)));assert.equal(sale.items[0].pid,'g2');
    const val=()=>o.call(()=>{const v=db.products.reduce((s,p)=>s+(+p.qty||0)*(+p.cost||0),0);
      const gl=[...db.stockMoves.flatMap(m=>m.postingLines||[]),...db.sales.flatMap(s=>s.posting?.lines||[])].filter(l=>l.code==='1400').reduce((s,l)=>s+(+l.debit||0)-(+l.credit||0),0);
      return [Math.round(v*100)/100,Math.round(gl*100)/100];});
    const [v0,gl0]=val();assert.equal(v0,gl0,'stock value = ledger before');

    // كاشير: للمالك بس
    o.call(()=>{window.__role=db.settings.role;CURRENT_ROLE='cashier';db.settings.role='cashier';});
    await o.evalJs('dupMergeApply()');
    assert.match(o.call(()=>document.getElementById('toast').textContent),/للمالك بس/);assert.equal(o.call(()=>db.products.length),2);
    o.call(()=>{CURRENT_ROLE='manager';db.settings.role=window.__role||'manager';});

    o.call(()=>{go('products');dupMergeModal();});
    await o.evalJs('dupMergeApply()');
    await wait();
    const after=plain(o.call(()=>db.products.map(p=>[p.id,p.qty,p.bq,Math.round(p.cost*100)/100])));
    // g1: 10 ب40 · g2: 6 ب50 (اتباع واحدة من الـ7) → 16 بمتوسط (400+300)/16 = 43.75
    assert.deepEqual(after,[['g1',16,{main:12,home:4},43.75]]);
    const [v1,gl1]=val();assert.equal(v1,gl1,'stock value = ledger after the merge');assert.equal(v1,v0);
    assert.deepEqual(plain(o.call(()=>db.sales.at(-1))).items,sale.items,'the posted sale is untouched');
    const srv=plain((await pg.query("select local_id,data->'qty' q,data->'bq' bq from public.v2_records where org_id=$1 and kind='products' order by local_id",[ids.mainShop])).rows);
    assert.deepEqual(srv.map(r=>[r.local_id,+r.q,r.bq]),[['g1',16,{main:12,home:4}]]);
    console.log('PASS merging two «غرا تنجيد» (10 at 40 + 6 at 50, one sold from the copy): the server accepts it, stock 16 = {main 12, home 4}, cost 43.75, stock value 700 = ledger, the posted sale untouched; cashier told «للمالك بس»');
    for(const a of apps)assert.deepEqual(a.errors,[]);
  }finally{for(const a of apps)try{a.close();}catch(_){}}
})().catch(e=>{console.error(e);process.exit(1);});
