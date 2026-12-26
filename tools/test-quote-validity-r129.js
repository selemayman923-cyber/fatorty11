// r129 (فحص 1.x عروض الأسعار): العرض ليه مدة صلاحية، وبيحفظ سعر الصنف وقت العرض.
// عند التحويل لفاتورة: لو انتهى أو السعر اتغيّر، البرنامج بيسأل الأول، والفاتورة بتطلع بسعر العرض زي ما هو.
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const plain=v=>JSON.parse(JSON.stringify(v));
(async()=>{const pg=await createAccountingDatabase();const apps=[];try{
  for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  await pg.exec(await fs.readFile('tools/fixtures/stock-reservations.sql.reference','utf8'));
  for(const f of ['sns-r75-stock-integrity.sql','sns-r76-supplier-finance.sql','sns-r117-cairo-date.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  const day=(await pg.query('select current_date::text d')).rows[0].d;
  const A=createShopApp(pg,ids.owner,'manager');apps.push(A);A.day(day);A.online(true);
  A.call(()=>{db.branches=[{id:'main',name:'الرئيسي'}];db.settings.activeBranch='main';
    db.products=[{id:'fm',name:'قماش كتان',unit:'متر',qty:100,bq:{main:100},cost:100,price:150}];
    db.customers=[{id:'w',name:'ورشة الأمل',phone:'01100000001',balance:0}];
    _rebuildCustIdx();_rebuildProdIdx();window.printThermal=()=>{};});
  await A.sync();
  const asks=[];A.call(()=>{window.__asks=[];window.__answer=true;window.confirmBox=async m=>{window.__asks.push(m);return window.__answer;};});
  const quote=()=>A.call(()=>{go('pos');cart=[{lid:uid(),pid:'fm',qty:2}];renderCart();
    const c=document.getElementById('posCustomer');c.value='w';c.dispatchEvent(new Event('change',{bubbles:true}));
    posSaveAsQuote();cart=[];renderCart();return db.quotes.at(-1).id;});
  const flush=()=>A.evalJs('new Promise(r=>setTimeout(r,0))');

  // ١) العرض بيتحفظ بمدة 7 أيام وبسعر الصنف وقت العرض
  const q1=quote();let q=plain(A.call(id=>db.quotes.find(x=>x.id===id),q1));
  assert.equal(q.validDays,7);assert.equal(q.validUntil,A.call(()=>snsDateAddDays(today(),7)));assert.equal(q.items[0].listPrice,150);
  A.call(()=>go('quotes'));assert.match(A.call(()=>document.querySelector('[data-quote-valid]').textContent),/لحد/);
  console.log('PASS a new quote is valid for 7 days and remembers the item price at quote time');

  // ٢) مفيش تغيير: التحويل زي الأول بالظبط ومن غير سؤال
  A.call(id=>convertQuote(id),q1);await flush();
  assert.equal(A.call(()=>window.__asks.length),0,'no question when nothing changed');
  assert.equal(A.call(()=>invLines[0].price),150);A.call(()=>saveInvoice());
  assert.equal(A.call(id=>db.quotes.find(x=>x.id===id).status,q1),'converted');
  console.log('PASS converting an unchanged, valid quote works exactly as before (no question)');

  // ٣) السعر اتغيّر: بيسأل، «لا» تسيب العرض مفتوح، «أيوه» تحوّل بسعر العرض
  const q2=quote();A.call(()=>{findProduct('fm').price=170;});
  A.call(()=>{window.__answer=false;});A.call(id=>convertQuote(id),q2);await flush();
  const msg=A.call(()=>window.__asks.at(-1));
  assert.match(msg,/أسعار اتغيرت من وقت العرض/);assert.match(msg,/قماش كتان: في العرض 150\.00 .* ودلوقتي 170\.00/);assert.match(msg,/بأسعار العرض زي ما هي/);
  assert.equal(A.call(id=>db.quotes.find(x=>x.id===id).status,q2),'open','«no» keeps the quote open');
  A.call(id=>viewQuote(id),q2);assert.match(A.call(()=>document.querySelector('[data-quote-price-change]').textContent),/في العرض 150\.00.*دلوقتي 170\.00/);A.call(()=>closeModal());
  A.call(()=>{window.__answer=true;});A.call(id=>convertQuote(id),q2);await flush();
  assert.equal(A.call(()=>invLines[0].price),150,'the invoice keeps the quoted price');A.call(()=>saveInvoice());
  assert.equal(A.call(id=>db.quotes.find(x=>x.id===id).status,q2),'converted');
  console.log('PASS a price change since the quote is shown before converting; «no» keeps it open, «yes» converts at the quoted price');

  // ٤) العرض انتهى
  A.call(()=>{findProduct('fm').price=150;});const q3=quote();
  A.call(id=>{const x=db.quotes.find(q=>q.id===id);x.date=snsDateAddDays(today(),-10);x.validUntil=snsDateAddDays(today(),-3);},q3);
  A.call(()=>go('quotes'));assert.match(A.call(()=>document.querySelector('[data-quote-expired]').textContent),/انتهى/);
  A.call(()=>{window.__answer=false;});A.call(id=>convertQuote(id),q3);await flush();
  assert.match(A.call(()=>window.__asks.at(-1)),/العرض انتهى يوم/);
  console.log('PASS an ended quote is marked in the list and asks before converting');

  // ٥) عرض من شاشة الفواتير بمدة يختارها صاحب المحل
  A.call(()=>{invoiceForm('quote');});
  assert.equal(A.call(()=>document.getElementById('inv_validDays').value),'7');
  A.call(()=>{document.getElementById('inv_validDays').value='30';const p=document.getElementById('inv_party');p.value='w';
    invLines=[{pid:'fm',qty:3,price:150}];renderInvLines();calcInv();saveInvoice();});
  q=plain(A.call(()=>db.quotes.at(-1)));assert.equal(q.validDays,30);assert.equal(q.validUntil,A.call(()=>snsDateAddDays(today(),30)));assert.equal(q.items[0].listPrice,150);
  console.log('PASS a quote from the invoices screen takes the chosen validity (30 days)');

  // ٦) العروض القديمة من غير مدة: زي ما هي (مفيش «انتهى»)
  A.call(()=>{db.quotes.push({id:'old',no:99,date:'2026-01-01',customerId:'w',customerName:'ورشة الأمل',items:[{pid:'fm',name:'قماش كتان',qty:1,price:120}],sub:120,disc:0,vat:0,vatP:0,total:120,status:'open'});window.__asks=[];});
  A.call(()=>convertQuote('old'));await flush();assert.equal(A.call(()=>window.__asks.length),0,'old quotes convert as before');A.call(()=>closeModal());
  console.log('PASS old quotes without a validity convert exactly as before');
  await A.sync();
}finally{for(const a of apps)try{a.close();}catch(_){} await pg.close();}process.exit(0);})().catch(e=>{console.error(e);process.exit(1);});
