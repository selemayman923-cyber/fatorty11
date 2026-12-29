// r162 (قرار صاحب التقوى: دمج تلقائي): الكاشير من غير نت بيحصّل «من القديم» على فاتورة، والمالك في نفس الوقت بيحصّل على نفس الفاتورة.
// قبل كده: المزامنة بتقف عند «مراجعة المزامنة». دلوقتي: اللي اتدفع من الجهازين بيتجمع، ولو عدّى الفاتورة الزيادة بتبقى رصيد مقدم للعميل.
const assert=require('node:assert/strict');const fs=require('node:fs/promises');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const plain=v=>JSON.parse(JSON.stringify(v));const r2=v=>Math.round(v*100)/100+0;const tick=(ms=50)=>new Promise(r=>setTimeout(r,ms));
async function scenario(ownerAmount){const pg=await createAccountingDatabase();const apps=[];try{
  for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  await pg.exec(await fs.readFile('tools/fixtures/stock-reservations.sql.reference','utf8'));
  for(const f of ['sns-r75-stock-integrity.sql','sns-r76-supplier-finance.sql','sns-r117-cairo-date.sql','sns-r82-warehouse-availability.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  const day=(await pg.query('select current_date::text d')).rows[0].d;
  const A=createShopApp(pg,ids.owner,'manager');apps.push(A);A.day(day);A.online(true);
  const stub=app=>app.call(()=>{window.confirmBox=async()=>true;window.fatAskAccount=async()=>'cash';window.promptBox=async()=>'';window.printThermal=()=>{};db.settings.cashierMustShift=false;});stub(A);
  A.call(()=>{snsSetActivity('upholstery');Object.assign(db.settings,{vat:0});db.products=[{id:'qt',name:'قطيفة بيج',unit:'متر',qty:500,bq:{main:500},cost:80,price:100}];
    db.customers=[{id:'w',name:'ورشة الأمل',phone:'01100000001',balance:0}];_rebuildProdIdx();_rebuildCustIdx();});
  await A.evalJs('snsWaitForSync(CURRENT_ORG)');await A.sync();
  // فاتورة آجل 300 من المالك
  A.call(()=>{go('pos');cart=[{lid:uid(),pid:'qt',qty:3,price:100}];renderCart();const s=document.getElementById('posCustomer');s.value='w';s.dispatchEvent(new Event('change',{bubbles:true}));
    const p=document.getElementById('posPay');p.value='credit';p.dispatchEvent(new Event('change',{bubbles:true}));posCheckout();try{closeModal();}catch(_){}});
  await A.evalJs('snsWaitForSync(CURRENT_ORG)');await A.sync();const inv=A.call(()=>db.sales.at(-1).id);
  const C=createShopApp(pg,ids.cashier,'cashier');apps.push(C);C.day(day);C.online(true);await C.evalJs('pullV2()');stub(C);
  // الكاشير من غير نت: فاتورة كاش 100 + «يدفع معاها من القديم» 200
  C.online(false);
  C.call(()=>{go('pos');cart=[{lid:uid(),pid:'qt',qty:1,price:100}];renderCart();const s=document.getElementById('posCustomer');s.value='w';s.dispatchEvent(new Event('change',{bubbles:true}));
    const p=document.getElementById('posPay');p.value='cash';p.dispatchEvent(new Event('change',{bubbles:true}));const a=document.getElementById('posOldAmt');a.value='200';a.dispatchEvent(new Event('input',{bubbles:true}));posCheckout();try{closeModal();}catch(_){}});
  await tick(80);try{C.call(()=>closeModal());}catch(_){}
  assert.equal(C.call(id=>db.sales.find(s=>s.id===id).dueAmount,inv),100,'cashier allocated 200 on the invoice');
  // المالك في نفس الوقت بيحصّل على نفس الفاتورة
  await A.evalJs(`snsSettleParty('sale','w',{preset:{amount:${ownerAmount},account:'cash'}})`);try{A.call(()=>closeModal());}catch(_){}
  await A.evalJs('snsWaitForSync(CURRENT_ORG)');await A.sync();
  // النت يرجع عند الكاشير
  C.online(true);C.call(()=>window.dispatchEvent(new Event('online')));
  for(let k=0;k<80;k++){await tick(50);if(C.call(()=>!snsReadOutbox()&&!V2_CONFLICT_ORG&&!_syncLock))break;}
  await C.evalJs('snsWaitForSync(CURRENT_ORG)');await C.sync();await A.evalJs('pullV2()');await C.evalJs('pullV2()');
  assert.equal(C.call(()=>V2_CONFLICT_ORG),null,'no sync review needed');
  const srv=async(kind,id)=>(await pg.query('select data from public.v2_records where org_id=$1 and kind=$2 and local_id=$3',[ids.mainShop,kind,id])).rows[0]?.data;
  const sInv=await srv('sales',inv),sCust=await srv('customers','w');
  const want=r2(300-200-ownerAmount);
  assert.equal(r2(sCust.balance),want,'customer balance = 300 − 200 − '+ownerAmount);
  assert.equal(r2(sInv.dueAmount),Math.max(0,want),'invoice due');assert.equal(r2(sInv.paidAmount),r2(300-Math.max(0,want)),'invoice paid never above its total');
  const cash=(await pg.query("select data from public.v2_records where org_id=$1 and kind='cash'",[ids.mainShop])).rows.map(x=>x.data);
  assert.equal(r2(cash.filter(m=>(m.acct||'cash')==='cash').reduce((t,m)=>t+(m.type==='in'?1:-1)*(+m.amount||0),0)),r2(100+200+ownerAmount),'drawer = everything actually received');
  if(want<0){const credit=cash.filter(m=>m.cashPurpose==='customerReceipt'&&m.ref==='w'&&/رصيد مقدم/.test(m.note||''));assert.equal(r2(credit.reduce((t,m)=>t+ +m.amount,0)),r2(-want),'the extra is a credit receipt for the customer');}
  for(const app of [A,C]){const st=plain(app.call(()=>{const c=findCustomer('w');const t=fatTrialBalance('','');return {bal:r2(c.balance),stmt:snsPartyLedgerBalance('customer',c),balanced:t.balanced,cash:r2(cashBalance())};}));
    assert.equal(st.bal,want);assert.equal(st.stmt,want,'statement = balance');assert.ok(st.balanced,'books balanced');assert.equal(st.cash,r2(100+200+ownerAmount));}
  assert.deepEqual([...(A.errors||[]),...(C.errors||[])],[]);
  return want;
}finally{for(const a of apps)try{a.close();}catch(_){} await pg.close();}}
(async()=>{
  const a=await scenario(50);// مفيش زيادة: الفاتورة يتبقى عليها 50
  const b=await scenario(150);// الزيادة 50 تبقى رصيد مقدم
  console.log(`PASS r162 merge collections from two devices on the same invoice: cashier offline «يدفع معاها من القديم» + owner collection merge automatically (balance ${a}, then ${b} with the extra as customer credit), invoice never overpaid, drawer = all money received, statement = balance, books balanced, no sync review`);
  process.exit(0);
})().catch(e=>{console.error(e);process.exit(1);});
