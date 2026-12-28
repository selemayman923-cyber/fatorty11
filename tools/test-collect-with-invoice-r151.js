// r151 (صاحب التقوى): «لما أعمل فاتورة وأحب أحصّل من العميل وقتها — ظبّطها بشكل احترافي».
// في شاشة البيع، لما العميل عليه فلوس قديمة: خانة «يدفع معاها من القديم» + زرار «الكل»، شغالة مع الكاش والآجل،
// والدرج والباقي بيتحسبوا على (الفاتورة + المحصّل)، وبعد الحفظ بيتسجل تحصيل بإيصال والرصيد يتظبط على الجهاز والخادم.
const assert=require('node:assert/strict');const fs=require('node:fs/promises');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const plain=v=>JSON.parse(JSON.stringify(v));const tick=(ms=40)=>new Promise(r=>setTimeout(r,ms));
(async()=>{const pg=await createAccountingDatabase();
  for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  await pg.exec(await fs.readFile('tools/fixtures/stock-reservations.sql.reference','utf8'));
  for(const f of ['sns-r75-stock-integrity.sql','sns-r76-supplier-finance.sql','sns-r117-cairo-date.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  const day=(await pg.query('select current_date::text d')).rows[0].d;
  const A=createShopApp(pg,ids.owner,'manager');A.day(day);A.online(true);
  A.call(()=>{window.confirmBox=async()=>true;snsSetActivity('upholstery');db.settings.cashierMustShift=false;
    db.products=[{id:'fm',name:'فوم',unit:'قطعة',qty:50,bq:{main:50},cost:400,price:500}];
    db.customers=[{id:'w',name:'ورشة الأمل',phone:'01100000001',balance:0},{id:'z',name:'ورشة صافية',phone:'01100000002',balance:0}];_rebuildProdIdx();_rebuildCustIdx();});
  await A.evalJs('snsWaitForSync(CURRENT_ORG)');await A.sync();
  A.call(()=>{go('pos');cart=[{lid:uid(),pid:'fm',qty:2,price:500}];renderCart();const s=document.getElementById('posCustomer');s.value='w';s.dispatchEvent(new Event('change',{bubbles:true}));
    const p=document.getElementById('posPay');p.value='credit';p.dispatchEvent(new Event('change',{bubbles:true}));posCheckout();});
  await tick(150);await A.evalJs('snsWaitForSync(CURRENT_ORG)');await A.sync();
  assert.equal(A.call(()=>findCustomer('w').balance),1000,'setup');
  const C=createShopApp(pg,ids.cashier,'cashier');C.day(day);C.online(true);await C.evalJs('pullV2()');C.call(()=>{window.confirmBox=async()=>true;db.settings.cashierMustShift=false;});
  const open=(cust,pay)=>C.call(([cust,pay])=>{go('pos');cart=[{lid:uid(),pid:'fm',qty:1,price:500}];renderCart();
    const s=document.getElementById('posCustomer');s.value=cust;s.dispatchEvent(new Event('change',{bubbles:true}));
    const p=document.getElementById('posPay');p.value=pay;p.dispatchEvent(new Event('change',{bubbles:true}));
    const panel=document.getElementById('posOldDebt');return {panel:panel?panel.textContent.replace(/\s+/g,' '):null};},[cust,pay]);
  // no old balance → no panel
  assert.equal(open('z','cash').panel,null,'panel must not show when nothing is owed');
  // 1) cash: invoice 500 + 300 from the old 1000; received 800 → change 0
  const o=open('w','cash');assert.ok(o.panel&&/1,000/.test(o.panel),'panel must show the old 1000');
  const r1=plain(C.call(()=>{const a=document.getElementById('posOldAmt');a.value='300';a.dispatchEvent(new Event('input',{bubbles:true}));
    const rc=document.getElementById('posReceived');rc.value='800';rc.dispatchEvent(new Event('input',{bubbles:true}));posUpdateChange();
    const change=document.getElementById('posChangeBox').textContent.replace(/\s+/g,' ');const hint=document.getElementById('posOldDebt').textContent.replace(/\s+/g,' ');
    const n=db.sales.length;posCheckout();return {change,hint,made:db.sales.length>n};}));
  assert.match(r1.change,/0\.00/,'change must be 0 when 800 covers 500 + 300');assert.match(r1.hint,/700/,'hint must show the balance after (700)');
  assert.ok(r1.made);await tick(300);await C.evalJs('snsWaitForSync(CURRENT_ORG)');await C.sync();await A.evalJs('pullV2()');
  let v=plain(C.call(()=>({bal:findCustomer('w').balance,last:db.sales.at(-1),receipt:db.cash.filter(c=>c.cashPurpose==='customerReceipt'||c.receiptNo).length})));
  assert.equal(v.last.total,500);assert.equal(v.last.dueAmount,0);assert.equal(v.bal,700,'old balance 1000 - 300');assert.ok(v.receipt>=1,'collection receipt');
  assert.equal(A.call(()=>findCustomer('w').balance),700,'server/owner agree');
  // 2) «الكل» button fills the whole old balance; credit invoice + 700 collected now
  open('w','credit');
  const r2=plain(C.call(()=>{document.querySelector('[data-old-all]').click();const amt=document.getElementById('posOldAmt').value;const n=db.sales.length;posCheckout();return {amt,made:db.sales.length>n};}));
  assert.equal(r2.amt,'700');assert.ok(r2.made);await tick(300);await C.evalJs('snsWaitForSync(CURRENT_ORG)');await C.sync();
  assert.equal(C.call(()=>findCustomer('w').balance),500,'1000-300 = 700 old, +500 new credit, -700 collected = 500');
  // the drawer: 800 + 700
  assert.equal(C.call(()=>Math.round(db.cash.filter(c=>(c.acct||'cash')==='cash').reduce((t,c)=>t+(c.type==='in'?+c.amount:-c.amount),0)*100)/100),1500);
  // the amount must not stick to the next sale for the same customer
  const again=plain(C.call(()=>{go('pos');cart=[{lid:uid(),pid:'fm',qty:1,price:500}];renderCart();const s=document.getElementById('posCustomer');s.value='w';s.dispatchEvent(new Event('change',{bubbles:true}));
    const p=document.getElementById('posPay');p.value='cash';p.dispatchEvent(new Event('change',{bubbles:true}));return document.getElementById('posOldAmt')?.value;}));
  assert.equal(again,'','the old amount must be empty on the next sale');
  // can't collect more than owed
  open('w','cash');const r3=plain(C.call(()=>{const a=document.getElementById('posOldAmt');a.value='9999';a.dispatchEvent(new Event('input',{bubbles:true}));return a.value;}));
  assert.equal(r3,'500','capped at what is owed');
  assert.equal(C.call(()=>snsReadOutbox()),null);
  console.log('PASS r151 collect with the invoice: panel when the customer owes, «all» button, cash change counts it, credit invoices too, receipt + balance synced, capped at the debt');
  process.exit(0);
})().catch(e=>{console.error(e);process.exit(1);});
