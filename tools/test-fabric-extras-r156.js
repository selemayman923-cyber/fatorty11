// r156 (صاحب التقوى اختار الأربعة): سعر خاص لكل ورشة، سجل قطع التوب، ملخص اليوم للمالك، وتنبيه النواقص في شاشة البيع.
const assert=require('node:assert/strict');const fs=require('node:fs/promises');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const plain=v=>JSON.parse(JSON.stringify(v));const tick=(ms=60)=>new Promise(r=>setTimeout(r,ms));
(async()=>{const pg=await createAccountingDatabase();
  for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  await pg.exec(await fs.readFile('tools/fixtures/stock-reservations.sql.reference','utf8'));
  for(const f of ['sns-r75-stock-integrity.sql','sns-r76-supplier-finance.sql','sns-r117-cairo-date.sql','sns-r82-warehouse-availability.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  const day=(await pg.query('select current_date::text d')).rows[0].d;
  const A=createShopApp(pg,ids.owner,'manager');A.day(day);A.online(true);
  A.call(()=>{window.confirmBox=async()=>true;window.printThermal=()=>{};snsSetActivity('upholstery');Object.assign(db.settings,{cashierMustShift:false,vat:0,company:'التقوى'});
    db.products=[{id:'qt',name:'قطيفة بيج',unit:'متر',qty:60,bq:{main:60},cost:80,price:140,minPrice:125,min:0},{id:'r7',name:'كتان رمادي',unit:'متر',qty:30,bq:{main:30},cost:60,price:110,min:0,upholstery:{kind:'fabric',roll:'R-7',family:'كتان',color:'رمادي'}},
      {id:'fm',name:'فوم أصفر 4 سم',unit:'لوح',qty:4,bq:{main:4},cost:130,price:150,min:5},{id:'gl',name:'غرا',unit:'كيلو',qty:50,bq:{main:50},cost:40,price:70,min:10}];
    db.customers=[{id:'w',name:'ورشة الأمل',phone:'01100000001',balance:1000},{id:'z',name:'ورشة النور',phone:'01100000002',balance:0}];_rebuildProdIdx();_rebuildCustIdx();});
  await A.evalJs('snsWaitForSync(CURRENT_ORG)');await A.sync();

  // A) سعر خاص: المالك يحدده من بطاقة العميل
  const form=plain(A.call(()=>{partyForm('customer','w');return null;}));await tick(20);
  const btn=A.call(()=>document.getElementById('snsSpOpen')?.textContent.trim()||null);assert.ok(btn&&/أسعار خاصة/.test(btn),'customer form must offer special prices: '+btn);
  A.call(()=>{document.getElementById('snsSpOpen').click();document.getElementById('snsSpItem').value='قطيفة بيج';document.getElementById('snsSpPrice').value='120';snsSpAdd();
    document.querySelector('.modal-f [data-cid]').click();});
  assert.deepEqual(plain(A.call(()=>findCustomer('w').prices)),{qt:120});
  // في شاشة البيع: السطر بياخد سعر الورشة، ويرجع للعادي لو العميل اتغير
  const pos=plain(A.call(()=>{go('pos');cart=[{lid:uid(),pid:'qt',qty:2}];renderCart();
    const s=document.getElementById('posCustomer');const total=()=>posCalc().total;
    const before=total();s.value='w';s.dispatchEvent(new Event('change',{bubbles:true}));const withW=total();const toastW=document.getElementById('toast').textContent;
    s.value='z';s.dispatchEvent(new Event('change',{bubbles:true}));const withZ=total();s.value='w';s.dispatchEvent(new Event('change',{bubbles:true}));
    const n=db.sales.length;const p=document.getElementById('posPay');p.value='cash';p.dispatchEvent(new Event('change',{bubbles:true}));posCheckout();try{closeModal();}catch(_){}
    return {before,withW,withZ,toastW,sale:db.sales.length>n?{total:db.sales.at(-1).total,price:db.sales.at(-1).items[0].price}:document.getElementById('toast').textContent};}));
  assert.equal(pos.before,280,'normal price first');assert.equal(pos.withW,240,'workshop price 120 × 2');assert.equal(pos.withZ,280,'back to normal for another customer');
  assert.match(pos.toastW,/سعر خاص في 1 صنف/);assert.deepEqual(pos.sale,{total:240,price:120},'the saved invoice keeps the special price');
  // الكاشير مايقدرش ينزل تحت «أقل سعر للكاشير» حتى بالسعر الخاص
  A.call(()=>{findCustomer('z').prices={qt:100};});
  assert.equal(A.call(()=>{CURRENT_ROLE='cashier';db.settings.role='cashier';try{return snsSpecialPrice(findProduct('qt'),'z');}finally{CURRENT_ROLE='manager';db.settings.role='manager';}}),125,'cashier floor');
  assert.equal(A.call(()=>snsSpecialPrice(findProduct('qt'),'z')),100,'the owner can sell at the special price');
  assert.equal(A.call(()=>{CURRENT_ROLE='cashier';db.settings.role='cashier';try{closeModal();snsCustomerPricesForm('w');return document.getElementById('snsSpRows')?'opened':'refused';}finally{CURRENT_ROLE='manager';db.settings.role='manager';}}),'refused','only the owner sets special prices');
  await A.evalJs('snsWaitForSync(CURRENT_ORG)');await A.sync();

  // B) سجل قطع التوب: البيعة اللي فاتت تظهر برقم الفاتورة والعميل والباقي
  // التوب R-7: اتقصّ منه 2 متر في الفاتورة اللي فاتت (الحركة زي ما البرنامج بيسجلها) و5 متر وارد
  A.call(()=>{const s=db.sales.at(-1);const p=findProduct('r7');db.stockMoves.push({id:uid(),date:today(),pid:'r7',name:p.name,delta:5,kind:'in',balance:35,note:'شراء'});
    db.stockMoves.push({id:uid(),date:today(),pid:'r7',name:p.name,delta:-2,kind:'out',balance:33,note:'بيع #'+s.no,ref:s.id});p.qty=33;p.bq={main:33};});
  const log=A.call(()=>{productForm('r7');return null;});await tick(20);
  assert.ok(A.call(()=>/سجل قطع التوب/.test(document.getElementById('snsRollLogBtn')?.textContent||'')),'fabric item form must offer the roll log');
  const lg=plain(A.call(()=>{snsRollLog('r7');const m=document.getElementById('modal');return {text:m.textContent.replace(/\s+/g,' '),rows:[...m.querySelectorAll('tbody tr')].map(tr=>[...tr.children].map(td=>td.textContent.trim()))};}));
  const no=A.call(()=>String(db.sales.at(-1).no));
  assert.ok(lg.rows.some(r=>r[1].includes('#'+no)&&r[1].includes('ورشة الأمل')&&r[2]==='-2'&&r[3]==='33'),'the cut shows with invoice, customer, −2 and 33 left: '+JSON.stringify(lg.rows));
  assert.match(lg.text,/R-7/);assert.match(lg.text,/اتقطع في فواتير\s*2/);assert.doesNotMatch(lg.text,/undefined|NaN/);

  // C) ملخص اليوم للمالك: الآجل والتحصيل والمصروفات والدرج والنواقص
  A.call(()=>{go('pos');cart=[{lid:uid(),pid:'gl',qty:3,price:70}];renderCart();const s=document.getElementById('posCustomer');s.value='z';s.dispatchEvent(new Event('change',{bubbles:true}));
    const p=document.getElementById('posPay');p.value='credit';p.dispatchEvent(new Event('change',{bubbles:true}));posCheckout();try{closeModal();}catch(_){}});
  await A.evalJs(`snsSettleParty('sale','w',{preset:{amount:300,account:'cash'}})`);try{A.call(()=>closeModal());}catch(_){}
  A.call(()=>{db.expenses.push({id:uid(),date:today(),amount:45,note:'أكياس',acct:'cash',cat:'نثريات'});});
  const text=A.call(()=>snsZFabricText(today()));
  assert.match(text,/آجل النهارده: 210/);assert.match(text,/تحصيل من العملاء: 300/);assert.match(text,/مصروفات: 45/);assert.match(text,/الدرج النهارده: داخل 540\.00 ج\.م · خارج 0\.00 ج\.م · الصافي 540\.00 ج\.م/,text);assert.doesNotMatch(text,/في الدرج دلوقتي/);
  assert.doesNotMatch(text,/القماش: 0 متر/,'no fabric line when no fabric was sold');
  assert.match(text,/قرب يخلص: .*فوم أصفر 4 سم \(4\)/);assert.doesNotMatch(text,/undefined|NaN/);

  // D) شريط النواقص في شاشة البيع: المالك يقدر يطلب من المورد، والكاشير يشوف بس
  const strip=plain(A.call(()=>{go('pos');return document.getElementById('snsLowStrip')?.textContent.trim()||'';}));
  assert.match(strip,/1 صنف قرب يخلص/,'strip: '+strip);
  const own=plain(A.call(()=>{document.querySelector('#snsLowStrip button').click();const m=document.getElementById('modal');const out={rows:m.querySelectorAll('tbody tr').length,buy:!![...m.querySelectorAll('button')].find(b=>/اطلب من المورد/.test(b.textContent))};closeModal();return out;}));
  assert.deepEqual(own,{rows:1,buy:true});
  const cash=plain(A.call(()=>{CURRENT_ROLE='cashier';db.settings.role='cashier';try{snsLowStockModal();const m=document.getElementById('modal');return {buy:!![...m.querySelectorAll('button')].find(b=>/اطلب من المورد/.test(b.textContent)),hint:/بلّغ المالك/.test(m.textContent)};}finally{closeModal();CURRENT_ROLE='manager';db.settings.role='manager';}}));
  assert.deepEqual(cash,{buy:false,hint:true});
  // بعد بيعة الغرا اللي نزّلته تحت 10، الشريط يتحدث لوحده
  A.call(()=>{go('pos');cart=[{lid:uid(),pid:'gl',qty:40,price:70}];renderCart();const p=document.getElementById('posPay');p.value='cash';p.dispatchEvent(new Event('change',{bubbles:true}));posCheckout();try{closeModal();}catch(_){}});
  await tick(30);assert.match(A.call(()=>document.getElementById('snsLowStrip')?.textContent||''),/2 صنف قرب يخلص/);
  await A.evalJs('snsWaitForSync(CURRENT_ORG)');await A.sync();
  assert.deepEqual(A.errors||[],[]);
  console.log('PASS r156 fabric extras: workshop special price (owner sets it, applies on the sales screen and the saved invoice, back to normal for others, cashier floor kept), roll cut log with invoice and customer, owner day summary with credit/collections/expenses/drawer/running-low, running-low strip on the sales screen (owner can reorder, cashier is told to tell the owner)');
  process.exit(0);
})().catch(e=>{console.error(e);process.exit(1);});
