// r133 (المرحلة 3، بند 1 — صاحب المحل اختار «ينبه صاحب النشاط»):
// صنف خلص في الفرع وموجود في مخزن البيت: الموظف بيشوف «موجود في مخزن البيت» وزرار «اطلب تحويل من صاحب المحل» بدل «بيع من المخزن ده».
// الطلب بيوصل للخادم، وصاحب المحل بيشوف شريط بعدد الطلبات وتنبيه أول ما طلب جديد يوصل. البيع مابيخصمش من المخزن التاني لوحده.
const assert=require('node:assert/strict'),fs=require('node:fs/promises');const plain=v=>JSON.parse(JSON.stringify(v));
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const tick=(ms=40)=>new Promise(r=>setTimeout(r,ms));
(async()=>{const pg=await createAccountingDatabase();const apps=[];try{
  for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  await pg.exec(await fs.readFile('tools/fixtures/stock-reservations.sql.reference','utf8'));
  for(const f of ['sns-r75-stock-integrity.sql','sns-r76-supplier-finance.sql','sns-r117-cairo-date.sql','sns-r82-warehouse-availability.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  const day=(await pg.query('select current_date::text d')).rows[0].d;
  const A=createShopApp(pg,ids.owner,'manager');apps.push(A);A.day(day);A.online(true);
  A.call(()=>{snsSetActivity('upholstery');db.branches=[{id:'main',name:'الرئيسي'},{id:'home',name:'مخزن البيت'}];db.settings.activeBranch='main';
    db.products=[{id:'fm',name:'فوم أصفر',unit:'لوح',qty:12,bq:{main:2,home:10},cost:130,price:150},{id:'zz',name:'فوم كحلي',unit:'لوح',qty:6,bq:{main:0,home:6},cost:130,price:150}];_rebuildProdIdx();window.toastLog=[];const t=window.toast;window.toast=(m,...a)=>{window.toastLog.push(String(m));return t(m,...a);};});
  await A.sync();
  const K=createShopApp(pg,ids.cashier,'cashier');apps.push(K);K.day(day);K.online(true);await K.evalJs('pullV2()');
  const requests=async()=>(await pg.query('select status,source_branch,target_branch,quantity::float q,product_id from public.sns_warehouse_requests order by created_at')).rows;

  // ١) الكاشير يدوس على صنف مش موجود هنا
  const where=plain(K.call(()=>{go('pos');cart=[];posTap('zz');const m=document.getElementById('modal');
    return {text:m.textContent.replace(/\s+/g,' '),sell:!!m.querySelector('[onclick^="snsSellFrom"]'),ask:[...m.querySelectorAll('[data-request-transfer]')].map(b=>b.textContent.trim()),cart:cart.length};}));
  assert.match(where.text,/مخزن البيت · 6 لوح/);assert.equal(where.sell,false,'no «sell from it» for staff');
  assert.deepEqual(where.ask,['📨 اطلب تحويل من صاحب المحل']);assert.match(where.text,/البيع مابيخصمش من المخزن التاني لوحده/);assert.equal(where.cart,0);
  K.call(()=>{document.querySelector('[data-request-transfer]').click();const f=document.querySelector('#modal form');f.elements.quantity.value='4';});
  await K.evalJs("snsWarehouseRequestSend(document.querySelector('#modal form'))");await tick(80);
  assert.deepEqual(await requests(),[{status:'pending',source_branch:'home',target_branch:'main',q:4,product_id:'zz'}]);
  console.log('PASS cashier: an item out of stock here shows where it is and «ask the owner for a transfer» (no selling straight from the other warehouse); the request reaches the server');

  // ٢) صاحب المحل بيشوف شريط بالطلبات
  await A.evalJs('snsPollOwnerRequests(true)');A.call(()=>go('pos'));await tick(20);
  const bar=plain(A.call(()=>{const b=document.getElementById('snsOwnerRequestsBar');return b?{n:b.dataset.ownerRequests,text:b.textContent.replace(/\s+/g,' ').trim(),h:b.querySelector('button').getBoundingClientRect?.().height}:null;}));
  assert.equal(bar.n,'1');assert.match(bar.text,/1 طلب تحويل مستني موافقتك · طلب تحويل: فوم كحلي 4 لوح من مخزن البيت لـ الرئيسي/);assert.match(bar.text,/افتح الطلبات/);
  A.call(()=>go('dashboard'));await tick(20);assert.ok(A.call(()=>!!document.getElementById('snsOwnerRequestsBar')),'also on the owner dashboard');
  A.call(()=>go('sales'));await tick(20);assert.ok(A.call(()=>!document.getElementById('snsOwnerRequestsBar')),'not on other screens');
  console.log('PASS owner: a bar on the till and the dashboard shows how many transfer requests wait, with the item, quantity and route, and a button to open them');

  // ٣) طلب جديد → تنبيه للمالك
  K.call(()=>{go('pos');cart=[];posTap('fm');cart.at(-1).qty=5;renderCart();const p=document.getElementById('posPay');p.value='cash';p.dispatchEvent(new Event('change',{bubbles:true}));posCheckout();});
  for(let i=0;i<30&&!K.call(()=>document.querySelector('[onclick^="snsWarehouseRequestOpen"]'));i++)await tick(100);
  K.call(()=>document.querySelector('[onclick^="snsWarehouseRequestOpen"]').click());await K.evalJs("snsWarehouseRequestSend(document.querySelector('#modal form'))");await tick(80);
  assert.equal((await requests()).length,2);
  await A.evalJs('snsPollOwnerRequests(true)');
  assert.ok(A.call(()=>window.toastLog.some(t=>/📨 طلب تحويل: فوم أصفر 3 لوح من مخزن البيت لـ الرئيسي/.test(t))),'owner is alerted about the new request');
  console.log('PASS a new request alerts the owner at once («📨 طلب تحويل: فوم أصفر 3 لوح من مخزن البيت لـ الرئيسي»)');

  // ٤) المخزن ماتحركش، وصاحب المحل لسه عنده «بيع من المخزن ده» و«حوّل منه لهنا»
  await A.evalJs('pullV2()');
  assert.deepEqual(plain(A.call(()=>[findProduct('fm').bq,findProduct('zz').bq])),[{main:2,home:10},{main:0,home:6}],'requests never move stock by themselves');
  const owner=plain(A.call(()=>{go('pos');cart=[];posTap('zz');const m=document.getElementById('modal');return {sell:!!m.querySelector('[onclick^="snsSellFrom"]'),transfer:!!m.querySelector('[onclick^="snsBringStock"]'),ask:!!m.querySelector('[data-request-transfer]')};}));
  assert.deepEqual(owner,{sell:true,transfer:true,ask:false});
  console.log('PASS stock does not move until the owner transfers; the owner keeps «transfer here» and «sell from it»');
}finally{for(const a of apps)try{a.close();}catch(_){} await pg.close();}process.exit(0);})().catch(e=>{console.error(e);process.exit(1);});
