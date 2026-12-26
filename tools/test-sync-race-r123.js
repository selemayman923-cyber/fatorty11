// r123 — بلاغ «فواتير بتنخصم قيمتها ومبتظهرش في حساب العميل» (فاتورة #20 مصطفي هاشم 300، و#65 عمر حسني 660):
// البيع حصل في نفس لحظة السحب التلقائي. save() مابيوسمش السجلات وقت القفل، فرصيد العميل الجديد (والمخزن)
// كان ليه نفس طابع النسخة السحابية → الدمج كان بياخد السحابي القديم، والفاتورة نفسها تفضل → الرصيد ناقص الفاتورة.
// 1) البيع أثناء السحب: رصيد العميل والمخزن بيتحفظوا على الجهاز والخادم.  2) جهازين غيّروا نفس العميل/الصنف: الحركتين بيتجمعوا.
// 3) الكشف بيبيّن الفرق وأنهي فاتورة، والمالك يطابق الرصيد على الكشف من غير قيد جديد.
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const plain=v=>JSON.parse(JSON.stringify(v));const r2=v=>Math.round(v*100)/100+0;
(async()=>{const pg=await createAccountingDatabase();const apps=[];try{
  for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  await pg.exec(await fs.readFile('tools/fixtures/stock-reservations.sql.reference','utf8'));
  for(const f of ['sns-r75-stock-integrity.sql','sns-r76-supplier-finance.sql','sns-r117-cairo-date.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  const day=(await pg.query('select current_date::text d')).rows[0].d;
  const A=createShopApp(pg,ids.owner,'manager');apps.push(A);A.day(day);A.online(true);
  A.call(()=>{snsSetActivity('upholstery');db.branches=[{id:'main',name:'الفرع الرئيسي'}];db.settings.activeBranch='main';
    db.products=[{id:'fm',name:'فوم أصفر 1.5 سم',unit:'لوح',qty:50,bq:{main:50},cost:130,price:150}];
    db.customers=[{id:'mh',name:'مصطفي هاشم',phone:'01100000001',balance:0}];
    db.cash=[{id:'open',type:'in',amount:5000,desc:'رصيد أول',date:today(),acct:'cash'}];
    _rebuildCustIdx();_rebuildProdIdx();window.confirmBox=async()=>true;window.fatAskAccount=async()=>'cash';});
  await A.sync();
  const settle=async app=>{await app.evalJs('snsWaitForSync(CURRENT_ORG)');await app.sync();};
  const server=async()=>{const rows=(await pg.query("select kind,local_id,data from public.v2_records where org_id=$1 and kind in ('customers','products','sales')",[ids.mainShop])).rows;
    const get=(k,id)=>rows.find(r=>r.kind===k&&r.local_id===id)?.data;
    return {balance:r2(+get('customers','mh').balance),qty:+(+get('products','fm').qty).toFixed(3),sales:rows.filter(r=>r.kind==='sales').length};};
  const sell=(app,q,pay='credit')=>app.call(([q,pay])=>{go('pos');cart=[{lid:uid(),pid:'fm',qty:q}];renderCart();
    const s=document.getElementById('posCustomer');s.value='mh';s.dispatchEvent(new Event('change',{bubbles:true}));
    const p=document.getElementById('posPay');p.value=pay;p.dispatchEvent(new Event('change',{bubbles:true}));
    const n=db.sales.length;posCheckout();try{closeModal();}catch(_){}return db.sales.length>n?db.sales.at(-1).no:null;},[q,pay]);

  // ١) فاتورة أولى عادية، والتانية بتتعمل وسحب تلقائي شغال
  assert.ok(sell(A,2));await settle(A);
  assert.deepEqual(await server(),{balance:300,qty:48,sales:1});
  A.evalJs("window._syncLock=true;window.__pull=pullV2({quiet:true}).finally(()=>{window._syncLock=false;})");
  const no=sell(A,2);assert.ok(no,'second sale while the automatic pull runs');
  await A.evalJs('window.__pull');
  const local=plain(A.call(()=>({balance:findCustomer('mh').balance,qty:findProduct('fm').qty})));
  assert.deepEqual(local,{balance:600,qty:46},'after the pull the device still has the customer balance and stock of the second sale');
  await A.evalJs('save()');await settle(A);
  assert.deepEqual(await server(),{balance:600,qty:46,sales:2},'and so does the server');
  console.log('PASS a sale made while the automatic pull runs keeps its customer balance and stock deduction on the device and the server (it used to vanish, leaving invoice #20 out of the balance)');

  // ٢) جهازين: الجهاز التاني باع وارتفع، والأول باع وقت السحب
  const B=createShopApp(pg,ids.owner,'manager');apps.push(B);B.day(day);B.online(true);
  await B.hydrateFromDatabase();B.call(()=>{window.confirmBox=async()=>true;});
  assert.ok(sell(B,3));await settle(B);
  assert.deepEqual(await server(),{balance:1050,qty:43,sales:3});
  A.evalJs("window._syncLock=true;window.__pull=pullV2({quiet:true}).finally(()=>{window._syncLock=false;})");
  assert.ok(sell(A,1));
  await A.evalJs('window.__pull');
  assert.deepEqual(plain(A.call(()=>({balance:findCustomer('mh').balance,qty:findProduct('fm').qty,bq:findProduct('fm').bq.main}))),{balance:1200,qty:42,bq:42},
    'both devices\' sales add up: 600 + 450 (other device) + 150 (this one), 46 − 3 − 1');
  await A.evalJs('save()');await settle(A);
  assert.deepEqual(await server(),{balance:1200,qty:42,sales:4});
  const conflicts=A.call(()=>(db.syncConflicts||[]).filter(c=>c.recId==='mh'||c.recId==='fm').map(c=>c.fields.map(f=>f.field)).flat());
  assert.deepEqual(plain(conflicts).filter(f=>['balance','qty','bq'].includes(f)),[],'no false conflict for balances that simply add up');
  console.log('PASS two devices selling to the same customer and from the same item while one pulls: both sales count (balance 1,200, stock 42)');

  // ٣) رصيد ناقص فاتورة (زي اللي حصل قبل الإصلاح): الكشف بيقول الفرق والفاتورة، والمالك يطابق
  A.call(()=>{const s=db.sales.find(x=>x.no===2);findCustomer('mh').balance=r2(findCustomer('mh').balance-300);s;save();});
  await settle(A);
  assert.equal((await server()).balance,900);
  A.call(()=>statement('customer','mh'));
  const gap=plain(A.call(()=>{const box=document.querySelector('[data-balance-gap]');return box?{gap:+box.dataset.balanceGap,text:box.textContent.replace(/\s+/g,' ')}:null;}));
  assert.equal(gap.gap,300);assert.match(gap.text,/بفرق 300\.00 ج\.م — غالبًا [^.]*#2/);assert.match(gap.text,/الكشف هو الصح/);
  const before=A.call(()=>db.journal?.length||0);
  await A.evalJs("snsAlignPartyBalance('customer','mh')");
  assert.equal(A.call(()=>findCustomer('mh').balance),1200);
  assert.equal(A.call(()=>db.journal?.length||0),before,'no new posting');
  assert.ok(A.call(()=>db.audit.some(a=>/مطابقة رصيد على الكشف/.test(a.action))),'audit entry');
  await settle(A);assert.equal((await server()).balance,1200,'server balance matches the statement');
  assert.equal(A.call(()=>document.querySelector('[data-balance-gap]')),null,'notice gone');
  // نفس شكل بيانات عمر حسني: #65 (660) واللي بعدها #66 بدأت من نفس الرصيد القديم → #65 بس
  assert.deepEqual(plain(A.call(()=>{const keep=db.sales;db.sales=[
      {id:'x64',no:64,customerId:'oh',ts:'1',total:660,balanceBefore:-13219,balanceAfter:-12559},
      {id:'x65',no:65,customerId:'oh',ts:'2',total:660,balanceBefore:-12559,balanceAfter:-11899},
      {id:'x66',no:66,customerId:'oh',ts:'3',total:960,balanceBefore:-12559,balanceAfter:-11599}];
    const r=snsBalanceGapInvoices('customer',{id:'oh'},660);db.sales=keep;return r;})),['#65'],'the invoice the next one skipped');
  console.log('PASS the statement shows the gap and the invoice that was missed, and the owner matches the saved balance to the statement without a new posting (synced to the server)');
}finally{for(const a of apps)try{a.close();}catch(_){} await pg.close();}process.exit(0);})().catch(e=>{console.error(e);process.exit(1);});
