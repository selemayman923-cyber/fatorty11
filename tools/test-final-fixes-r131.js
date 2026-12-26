// r131 (مراجعة الجولة): عيبين اتلقوا في المراجعة.
// ١) عرض السعر كان بيتعلّم «تحوّل» أول ما شاشة الفاتورة تتفتح، حتى لو اتقفلت من غير حفظ → العرض يختفي من «مفتوح» على الفاضي.
// ٢) المدير اللي عميله متخطي حد الائتمان ومتأخر كان بيتسأل عن الحد مرتين.
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const tick=()=>new Promise(r=>setTimeout(r,20));
(async()=>{const pg=await createAccountingDatabase();const apps=[];try{
  for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  await pg.exec(await fs.readFile('tools/fixtures/stock-reservations.sql.reference','utf8'));
  for(const f of ['sns-r75-stock-integrity.sql','sns-r76-supplier-finance.sql','sns-r117-cairo-date.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  const day=(await pg.query('select current_date::text d')).rows[0].d;
  const A=createShopApp(pg,ids.owner,'manager');apps.push(A);A.day(day);A.online(true);
  A.call(()=>{db.branches=[{id:'main',name:'الرئيسي'}];db.settings.activeBranch='main';
    db.products=[{id:'fm',name:'قماش كتان',unit:'متر',qty:100,bq:{main:100},cost:100,price:150}];
    db.customers=[{id:'w',name:'ورشة الأمل',phone:'01100000001',balance:0},{id:'late',name:'ورشة متأخرة',phone:'01100000002',balance:0,creditLimit:400}];
    db.cash=[{id:'open',type:'in',amount:5000,note:'رصيد أول',date:today(),acct:'cash'}];
    _rebuildCustIdx();_rebuildProdIdx();window.printThermal=()=>{};window.fatAskAccount=async()=>'cash';
    window.__asked=[];window.__answer=true;window.confirmBox=async t=>{window.__asked.push(String(t));return window.__answer;};});
  await A.sync();const settle=async()=>{await A.evalJs('snsWaitForSync(CURRENT_ORG)');await A.sync();};

  // ١) عرض السعر
  const qid=A.call(()=>{go('pos');cart=[{lid:uid(),pid:'fm',qty:2}];renderCart();
    const c=document.getElementById('posCustomer');c.value='w';c.dispatchEvent(new Event('change',{bubbles:true}));
    posSaveAsQuote();cart=[];renderCart();return db.quotes.at(-1).id;});
  A.call(id=>{convertQuote(id);closeModal();},qid);
  assert.equal(A.call(id=>db.quotes.find(q=>q.id===id).status,qid),'open','closing the invoice without saving keeps the quote open');
  A.call(()=>go('quotes'));assert.ok(A.call(()=>[...document.querySelectorAll('.sns-q-act button')].some(b=>b.textContent.includes('تحويل لفاتورة'))),'the convert button is still there');
  A.call(id=>{convertQuote(id);saveInvoice();},qid);await tick();
  const q=JSON.parse(JSON.stringify(A.call(id=>db.quotes.find(q=>q.id===id),qid)));
  assert.equal(q.status,'converted');assert.equal(q.saleId,A.call(()=>db.sales.at(-1).id),'the quote points at its invoice');
  assert.equal(A.call(()=>db.sales.at(-1).total),300);
  A.call(()=>{invoiceForm('sale');closeModal();});assert.equal(A.call(()=>window._snsInvQuoteId),null,'a plain invoice is not tied to a quote');
  await settle();
  console.log('PASS a quote is marked converted only when its invoice is saved (closing the screen keeps it open)');

  // ٢) حد الائتمان + متأخرات: كل سؤال مرة واحدة
  const start=async(cust,q,pay)=>{A.call(([cust,q,pay])=>{go('pos');cart=[{lid:uid(),pid:'fm',qty:q}];renderCart();
    const s=document.getElementById('posCustomer');s.value=cust;s.dispatchEvent(new Event('change',{bubbles:true}));
    const p=document.getElementById('posPay');p.value=pay;p.dispatchEvent(new Event('change',{bubbles:true}));},[cust,q,pay]);
    await tick();A.call(()=>{window.__n=db.sales.length;window.__asked=[];posCheckout();});};
  await start('late',2,'credit');await tick();await settle();
  A.call(()=>{const s=db.sales.filter(x=>x.customerId==='late')[0];s.dueDate='2026-10-01';save();});await settle();
  await start('late',2,'credit');await tick();await tick();
  const asked=A.call(()=>window.__asked);
  assert.equal(asked.filter(t=>/تجاوز الحد الائتماني/.test(t)).length,1,'credit limit asked once');
  assert.equal(asked.filter(t=>/فاتورة متأخرة/.test(t)).length,1,'overdue asked once');
  assert.equal(A.call(()=>db.sales.length-window.__n),1,'the sale goes through after both answers');
  A.call(()=>{window.__answer=false;});await start('late',1,'credit');await tick();await tick();
  assert.equal(A.call(()=>db.sales.length-window.__n),0,'«no» to the limit stops the sale');
  await settle();
  console.log('PASS a manager selling over the limit to an overdue workshop is asked each question once, and the sale completes');
}finally{for(const a of apps)try{a.close();}catch(_){} await pg.close();}process.exit(0);})().catch(e=>{console.error(e);process.exit(1);});
