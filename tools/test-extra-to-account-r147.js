// r147 (صاحب التقوى): زبون عليه قديم، خد فاتورة ودفع أكتر منها عشان ينزّل من القديم (أو يسيب عربون)؛
// البرنامج كان بيعتبر الزيادة «باقي» ويسيب الحساب زي ما هو، ولازم يدخل يعمل «تحصيل دين» لوحده.
// دلوقتي: لما فيه عميل والمدفوع أكتر من الفاتورة، يظهر اختيار «الزيادة تنزل من رصيده» (أو «تتسجل رصيد ليه» لو مش عليه حاجة)،
// والفاتورة بتتسجل مدفوعة، والزيادة بتتسجل تحصيل من نفس الدرج — على الجهاز وعلى الخادم.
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
    db.products=[{id:'fm',name:'فوم أصفر 4 سم',unit:'قطعة',qty:50,bq:{main:50},cost:900,price:1000}];
    db.customers=[{id:'old',name:'ورشة عليها قديم',phone:'01100000001',balance:0},{id:'new',name:'ورشة جديدة',phone:'01100000002',balance:0}];
    db.suppliers=[];_rebuildProdIdx();_rebuildCustIdx();});
  await A.evalJs('snsWaitForSync(CURRENT_ORG)');await A.sync();
  // the workshop owes 1000 from before (a credit sale)
  A.call(()=>{go('pos');cart=[{lid:uid(),pid:'fm',qty:1,price:1000}];renderCart();const s=document.getElementById('posCustomer');s.value='old';s.dispatchEvent(new Event('change',{bubbles:true}));
    const p=document.getElementById('posPay');p.value='credit';p.dispatchEvent(new Event('change',{bubbles:true}));posCheckout();});
  await tick(150);await A.evalJs('snsWaitForSync(CURRENT_ORG)');await A.sync();
  assert.equal(A.call(()=>findCustomer('old').balance),1000,'setup: old balance 1000');
  const C=createShopApp(pg,ids.cashier,'cashier');C.day(day);C.online(true);await C.evalJs('pullV2()');
  C.call(()=>{window.confirmBox=async()=>true;db.settings.cashierMustShift=false;});
  const sell=async(cust,qty,received,tickBox)=>{const r=C.call(([cust,qty,received,tickBox])=>{go('pos');cart=[{lid:uid(),pid:'fm',qty,price:1000}];renderCart();
      const s=document.getElementById('posCustomer');s.value=cust;s.dispatchEvent(new Event('change',{bubbles:true}));
      const p=document.getElementById('posPay');p.value='cash';p.dispatchEvent(new Event('change',{bubbles:true}));
      const rc=document.getElementById('posReceived');rc.value=String(received);rc.dispatchEvent(new Event('input',{bubbles:true}));posUpdateChange();
      const box=document.getElementById('posExtraToAccount');const label=box?box.closest('label')?.textContent.replace(/\s+/g,' ').trim():'';
      if(box&&tickBox){box.checked=true;box.dispatchEvent(new Event('change',{bubbles:true}));}
      const change=document.getElementById('posChangeBox').textContent.replace(/\s+/g,' ');
      const n=db.sales.length;posCheckout();return {offered:!!box,label,change,made:db.sales.length>n};},[cust,qty,received,tickBox]);
    await tick(300);await C.evalJs('snsWaitForSync(CURRENT_ORG)');await C.sync();await A.evalJs('pullV2()');return r;};
  // 1) owes 1000, invoice 5000, pays 5500 and ticks → 500 off the old balance
  const one=await sell('old',5,5500,true);
  assert.ok(one.offered,'no choice to put the extra on the account');assert.match(one.label,/رصيده|القديم/);
  assert.ok(one.made,'sale not made');
  let s=plain(C.call(()=>({bal:findCustomer('old').balance,last:db.sales.at(-1),cash:db.cash.filter(c=>c.ref==='old'||c.partyId==='old').map(c=>[c.type,c.amount,c.cashPurpose])})));
  assert.equal(s.last.total,5000);assert.equal(s.last.paidAmount,5000);assert.equal(s.last.dueAmount,0);
  assert.equal(s.bal,500,'500 should come off the old 1000');
  assert.equal(A.call(()=>findCustomer('old').balance),500,'owner device / server must agree');
  // 2) owes nothing, invoice 5000, pays 7000 and ticks → 2000 kept as credit (deposit)
  const two=await sell('new',5,7000,true);
  assert.ok(two.offered);assert.match(two.label,/رصيد ليه|عربون|مقدم/);
  assert.equal(C.call(()=>findCustomer('new').balance),-2000,'2000 should be kept as credit for the workshop');
  assert.equal(A.call(()=>findCustomer('new').balance),-2000);
  // 3) not ticked → plain change, balance untouched
  const three=await sell('old',1,1200,false);assert.match(three.change,/الباقي للعميل/);
  assert.equal(C.call(()=>findCustomer('old').balance),500,'without the tick the balance must not move');
  // the drawer got 5500 + 7000 + 1000 (1200 minus 200 change)
  const drawer=C.call(()=>Math.round(db.cash.filter(c=>(c.acct||'cash')==='cash').reduce((t,c)=>t+(c.type==='in'?+c.amount:-c.amount),0)*100)/100);
  assert.equal(drawer,13500,'drawer total');
  assert.equal(C.call(()=>snsReadOutbox()),null,'everything synced');
  console.log('PASS r147 extra paid on a sale: offered with a customer, goes off the old balance or is kept as credit, synced; untouched without the tick');
  process.exit(0);
})().catch(e=>{console.error(e);process.exit(1);});
