// r136 (المرحلة 3، بند 4 — البيع وقت الجرد؛ صاحب المحل قال «شوف الصح»):
// قبل كده الفرق كان بيتحسب على الرصيد وقت «اعتماد التسويات»، فلو الكاشير باع وانت بتعد، الرصيد كان بيرجع زيادة باللي اتباع.
// دلوقتي الجرد بيحفظ رصيد الصنف لحظة ما اتعد، والفرق = المعدود − رصيد لحظة العد، والمالك بيشوف «اتباع أثناء العد» قبل التأكيد.
const assert=require('node:assert/strict'),fs=require('node:fs/promises');const plain=v=>JSON.parse(JSON.stringify(v));
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const tick=(ms=40)=>new Promise(r=>setTimeout(r,ms));
(async()=>{const pg=await createAccountingDatabase();const apps=[];try{
  for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  await pg.exec(await fs.readFile('tools/fixtures/stock-reservations.sql.reference','utf8'));
  for(const f of ['sns-r75-stock-integrity.sql','sns-r76-supplier-finance.sql','sns-r117-cairo-date.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  const day=(await pg.query('select current_date::text d')).rows[0].d;
  const A=createShopApp(pg,ids.owner,'manager');apps.push(A);A.day(day);A.online(true);
  A.call(()=>{snsSetActivity('upholstery');db.branches=[{id:'main',name:'الرئيسي'},{id:'home',name:'مخزن البيت'}];db.settings.activeBranch='main';
    db.products=[{id:'fm',name:'فوم أصفر',unit:'لوح',qty:15,bq:{main:10,home:5},cost:130,price:150},{id:'zz',name:'فوم كحلي',unit:'لوح',qty:10,bq:{main:10,home:0},cost:130,price:150}];
    db.cash=[{id:'open',type:'in',amount:1000,note:'رصيد أول',date:today(),acct:'cash'}];_rebuildProdIdx();window.__asked=[];window.confirmBox=async t=>{window.__asked.push(String(t));return true;};});
  await A.sync();
  const K=createShopApp(pg,ids.cashier,'cashier');apps.push(K);K.day(day);K.online(true);await K.evalJs('pullV2()');
  const settle=async(app)=>{await app.evalJs('snsWaitForSync(CURRENT_ORG)');await app.sync();};
  const sell=async(pid,q)=>{K.call(([pid,q])=>{go('pos');cart=[];posTap(pid);cart.at(-1).qty=q;renderCart();const p=document.getElementById('posPay');p.value='cash';p.dispatchEvent(new Event('change',{bubbles:true}));posCheckout();try{closeModal();}catch(_){}},[pid,q]);await tick(60);await settle(K);};
  const server=async()=>Object.fromEntries((await pg.query("select local_id,data from public.v2_records where org_id=$1 and kind='products'",[ids.mainShop])).rows.map(r=>[r.local_id,{qty:+r.data.qty,bq:r.data.bq}]));

  // ١) المالك عدّ 9 لوح في الرئيسي (النظام كان 10)، وبعدها الكاشير باع 2
  A.call(()=>{go('stocktake');stkSet('fm',9);});
  await sell('fm',2);await A.evalJs('pullV2()');
  assert.equal(A.call(()=>fatBQOf(findProduct('fm'),'main')),8,'the sale reached the owner device');
  A.call(()=>views.stocktake());
  const row=A.call(()=>document.querySelector('[data-stk-moved]')?.textContent||'');
  assert.match(row,/اتباع أثناء العد 2 · دلوقتي 8/);
  await A.evalJs('stkSave()');await settle(A);
  const asked=A.call(()=>window.__asked.at(-1));
  assert.match(asked,/البيع كمّل وقت الجرد، والفرق اتحسب على رصيد لحظة العد:/);assert.match(asked,/فوم أصفر: اتباع أثناء العد 2/);
  const fm=plain(A.call(()=>({qty:findProduct('fm').qty,bq:findProduct('fm').bq})));
  assert.deepEqual(fm,{qty:12,bq:{main:7,home:5}},'counted 9, 2 sold after the count → 7 on the shelf (old code gave 9)');
  assert.deepEqual((await server()).fm,{qty:12,bq:{main:7,home:5}},'server agrees; sum of warehouses = total');
  const take=plain(A.call(()=>db.stockTakes.at(-1).items[0]));
  assert.deepEqual([take.system,take.actual,take.diff,take.movedDuring,take.systemNow],[10,9,-1,2,8]);
  console.log('PASS counted 9 of 10, the cashier sold 2 meanwhile → the shelf is 7 (not 9): the variance uses the stock at count time, the owner sees «اتباع أثناء العد 2», server agrees');

  // ٢) اتباع أكتر من اللي اتعد → يطلب يعيد العد
  A.call(()=>{go('stocktake');stkSet('zz',1);});
  await sell('zz',3);await sell('zz',7);await A.evalJs('pullV2()');
  A.call(()=>window.__asked=[]);await A.evalJs('stkSave()');
  assert.match(A.call(()=>document.getElementById('toast').textContent),/اتباع من الصنف أثناء العد أكتر من اللي اتعد/);
  assert.equal(A.call(()=>window.__asked.length),0);assert.equal(A.call(()=>findProduct('zz').qty),0,'nothing posted');
  console.log('PASS sold more during the count than was counted → «count it again», nothing posted');

  // ٣) جرد عادي من غير بيع: زي الأول
  A.call(()=>{stkReset();go('stocktake');stkSet('fm',6);});await A.evalJs('stkSave()');await settle(A);
  assert.deepEqual(plain(A.call(()=>findProduct('fm').bq)),{main:6,home:5});
  assert.doesNotMatch(A.call(()=>window.__asked.at(-1)),/أثناء الجرد|أثناء العد/);
  console.log('PASS a count with no sales in between works exactly as before');
}finally{for(const a of apps)try{a.close();}catch(_){} await pg.close();}process.exit(0);})().catch(e=>{console.error(e);process.exit(1);});
