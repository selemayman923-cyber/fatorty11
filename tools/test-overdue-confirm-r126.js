// r126-2 (فحص 6.4): ورشة عليها فاتورة عدّت ميعادها — قبل البيع آجل بيظهر سؤال بالعدد والمبلغ وأقدم فاتورة.
// «لأ» = مفيش فاتورة، و«أيوه» = نفس الضغطة بتكمل بكل الـwrappers (خصم المستوى r123، وغيره). الكاش مابيسألش.
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const tick=()=>new Promise(r=>setTimeout(r,20));
(async()=>{const pg=await createAccountingDatabase();const apps=[];try{
  for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  await pg.exec(await fs.readFile('tools/fixtures/stock-reservations.sql.reference','utf8'));
  for(const f of ['sns-r75-stock-integrity.sql','sns-r76-supplier-finance.sql','sns-r117-cairo-date.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  const day=(await pg.query('select current_date::text d')).rows[0].d;
  const A=createShopApp(pg,ids.owner,'manager');apps.push(A);A.day(day);A.online(true);
  A.call(()=>{snsSetActivity('upholstery');db.branches=[{id:'main',name:'الرئيسي'}];db.settings.activeBranch='main';
    db.products=[{id:'fm',name:'فوم أصفر',unit:'لوح',qty:100,bq:{main:100},cost:130,price:150}];
    db.customers=[{id:'late',name:'ورشة متأخرة',phone:'01100000001',balance:0},{id:'ok',name:'ورشة منتظمة',phone:'01100000002',balance:0}];
    db.cash=[{id:'open',type:'in',amount:5000,note:'رصيد أول',date:today(),acct:'cash'}];
    _rebuildCustIdx();_rebuildProdIdx();window.fatAskAccount=async()=>'cash';
    window.__asked=[];window.__answer=true;window.confirmBox=async text=>{window.__asked.push(String(text));return window.__answer;};});
  await A.sync();const settle=async()=>{await A.evalJs('snsWaitForSync(CURRENT_ORG)');await A.sync();};
  const start=async(cust,q,pay)=>{A.call(([cust,q,pay])=>{go('pos');cart=[{lid:uid(),pid:'fm',qty:q}];renderCart();
    const s=document.getElementById('posCustomer');s.value=cust;s.dispatchEvent(new Event('change',{bubbles:true}));
    const p=document.getElementById('posPay');p.value=pay;p.dispatchEvent(new Event('change',{bubbles:true}));},[cust,q,pay]);
    await tick();A.call(()=>{window.__n=db.sales.length;window.__asked=[];posCheckout();});};
  const made=()=>A.call(()=>db.sales.length-window.__n);
  // فاتورتين آجل قديمين، واحدة عدّى ميعادها
  await start('late',1,'credit');await tick();await start('late',2,'credit');await tick();await settle();
  A.call(()=>{const [a,b]=db.sales.filter(s=>s.customerId==='late');a.dueDate='2026-10-01';b.dueDate='2026-11-15';save();});await settle();

  // «لأ»
  A.call(()=>{window.__answer=false;});await start('late',1,'credit');await tick();
  const asked=A.call(()=>window.__asked);
  assert.equal(asked.length,1);
  assert.match(asked[0],/ورشة متأخرة عليه 2 فاتورة متأخرة بإجمالي 450\.00 ج\.م\. أقدم واحدة #\d+ متأخرة \d+ يوم/);
  assert.match(asked[0],/تكمل البيع آجل برضه؟/);
  assert.equal(made(),0,'«no» → no invoice');assert.equal(A.call(()=>cart.length),1,'cart kept');
  // «أيوه»
  A.call(()=>{window.__answer=true;});await start('late',1,'credit');await tick();await tick();
  assert.equal(made(),1,'«yes» → the same press completes the sale');
  assert.equal(A.call(()=>window._snsOverdueOk),null,'approval is used once');
  await settle();
  // الفاتورة الجاية تسأل تاني
  await start('late',1,'credit');await tick();assert.equal(A.call(()=>window.__asked.length),1,'asks again next time');await tick();await tick();await settle();
  // كاش: مفيش سؤال
  await start('late',1,'cash');await tick();assert.equal(A.call(()=>window.__asked.length),0);assert.equal(made(),1);await settle();
  // ورشة منتظمة: مفيش سؤال
  await start('ok',1,'credit');await tick();assert.equal(A.call(()=>window.__asked.length),0);assert.equal(made(),1);await settle();
  console.log('PASS credit sale to a workshop with overdue invoices asks first (count, amount, oldest, days); «no» keeps the cart, «yes» completes the same sale once; cash sales and on-time workshops are not asked');

  // الكاشير
  const C=createShopApp(pg,ids.cashier,'cashier');apps.push(C);C.day(day);C.online(true);await C.hydrateFromDatabase();
  C.call(()=>{window.__asked=[];window.confirmBox=async t=>{window.__asked.push(String(t));return true;};window.fatAskAccount=async()=>'cash';});
  C.call(()=>{go('pos');cart=[{lid:uid(),pid:'fm',qty:1}];renderCart();const s=document.getElementById('posCustomer');s.value='late';s.dispatchEvent(new Event('change',{bubbles:true}));
    const p=document.getElementById('posPay');p.value='credit';p.dispatchEvent(new Event('change',{bubbles:true}));window.__n=db.sales.length;posCheckout();});
  await tick();await tick();
  assert.equal(C.call(()=>window.__asked.length),1);assert.equal(C.call(()=>db.sales.length-window.__n),1);
  await C.evalJs('snsWaitForSync(CURRENT_ORG)');await C.sync();
  console.log('PASS the cashier gets the same question and the sale syncs');
}finally{for(const a of apps)try{a.close();}catch(_){} await pg.close();}process.exit(0);})().catch(e=>{console.error(e);process.exit(1);});
