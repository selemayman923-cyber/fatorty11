// r183 (التقوى 31/12): الرصيد الدائن لازم يقفل الفواتير المفتوحة لوحده (الأقدم الأول) بعد ما المزامنة تنجح.
// 1) زي «رضا تبع عبده ورده»: فاتورة آجلة 500 وبعدين مرتجع من غير فاتورة «على الحساب» 200 → الفاتورة باقي منها 300 مش 500
// 2) زي «محمد مرسي الباز»: ليه رصيد دائن 300 وبعدين فاتورة آجلة 1000 → الفاتورة باقي منها 700 مش 1000
// 3) والجهاز أوفلاين: مايقفلش لحد ما يرجع ويزامن (عشان جهازين مايقفلوش نفس الفاتورة مرتين)
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const plain=v=>JSON.parse(JSON.stringify(v));const tick=(ms=60)=>new Promise(r=>setTimeout(r,ms));
(async()=>{const pg=await createAccountingDatabase();
  for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  await pg.exec(await fs.readFile('tools/fixtures/stock-reservations.sql.reference','utf8'));
  for(const f of ['sns-r75-stock-integrity.sql','sns-r76-supplier-finance.sql','sns-r117-cairo-date.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  const day=(await pg.query('select current_date::text d')).rows[0].d;
  const M=createShopApp(pg,ids.owner,'manager');M.day(day);M.online(true);
  M.call(()=>{snsSetActivity('upholstery');db.branches=[{id:'main',name:'الرئيسي'}];db.settings.activeBranch='main';
    db.products=[{id:'st',name:'ستارة 10 سم',unit:'قطعة',cat:'فوم',qty:50,bq:{main:50},cost:33,price:38},
      {id:'qt',name:'قطيفة بيج',unit:'متر',cat:'أقمشة',qty:30,bq:{main:30},cost:80,price:140,upholstery:{kind:'fabric',family:'قطيفة',color:'بيج',roll:'R-1',widthCm:140}}];
    db.customers=[{id:'w1',name:'ورشة الأمل',phone:'01100000001',balance:0}];db.banks=[];
    db.cash=[{id:'open',type:'in',amount:5000,note:'رصيد أول',date:today(),acct:'cash'}];
    _rebuildCustIdx();_rebuildProdIdx();window.confirmBox=async()=>true;window.fatAskAccount=async()=>'cash';window.printThermal=()=>{};});
  await M.sync();
  const settle=async()=>{await M.evalJs('snsWaitForSync(CURRENT_ORG)');await M.sync();};
  const state=()=>plain(M.call(()=>({st:findProduct('st').qty,qt:findProduct('qt').qty,bal:findCustomer('w1').balance,drawer:cashBalance(),errs:(window._snsLastSyncError||'')})));
  const server=async()=>{const q=async(k,id)=>(await pg.query(`select data from v2_records where kind=$1 and local_id=$2`,[k,id])).rows[0]?.data;
    return {st:+(await q('products','st')).qty,qt:+(await q('products','qt')).qty,bal:+(await q('customers','w1')).balance};};
  const cancel=async rid=>{M.call(()=>{go('pos');cart=[];});await M.evalJs(`snsReverseReturn(${JSON.stringify(rid)})`);
    const c=plain(M.call(()=>({cart:cart.map(l=>[l.pid,l.qty,l.price,l.revRet]),pay:document.getElementById('posPay').value,cust:document.getElementById('posCustomer').value,disc:posDiscount})));
    M.call(()=>{posCheckout();try{closeModal();}catch(_){}});await tick();await settle();return c;};
  const freeReturn=async(pid,qty,price)=>{M.call(([pid,qty,price])=>{go('returns');snsFreeReturnForm('sale');snsFreeRet.lines=[{pid,qty,price}];
      document.getElementById('fr_party').value='w1';document.getElementById('fr_mode').value='credit';document.getElementById('fr_wh').value='main';document.getElementById('fr_reason').value='مرتجع';},[pid,qty,price]);
    await M.evalJs('snsSaveFreeReturn()');try{M.call(()=>closeModal());}catch(_){}await settle();return plain(M.call(()=>db.returns.at(-1)));};
  const creditSale=async(qty)=>{M.call(qty=>{go('pos');cart=[{pid:'st',qty,price:100,name:'ستارة 10 سم'}];renderCart();
      const c=document.getElementById('posCustomer');c.value='w1';c.dispatchEvent(new Event('change',{bubbles:true}));
      const p=document.getElementById('posPay');p.value='credit';p.dispatchEvent(new Event('change',{bubbles:true}));posCheckout();try{closeModal();}catch(_){}},qty);
    await tick();await settle();await tick(120);await settle();return plain(M.call(()=>db.sales.at(-1)));};
  const inv=id=>plain(M.call(id=>{const s=db.sales.find(x=>x.id===id);return {due:s.dueAmount,paid:s.paidAmount,credit:s.creditApplied||0};},id));
  const srvInv=async id=>{const d=(await pg.query(`select data from v2_records where kind='sales' and local_id=$1`,[id])).rows[0].data;return {due:+d.dueAmount,paid:+d.paidAmount,credit:+(d.creditApplied||0)};};
  // 1) رضا
  const s1=await creditSale(5);assert.equal(s1.total,500);assert.equal(s1.payMethod,'credit');assert.equal(state().bal,500);assert.equal(inv(s1.id).due,500);
  await freeReturn('st',2,100);await tick(120);await settle();
  assert.equal(state().bal,300,'balance after the return');
  assert.deepEqual(inv(s1.id),{due:300,paid:200,credit:200},'open invoice settled from the return credit');
  assert.deepEqual(await srvInv(s1.id),{due:300,paid:200,credit:200},'server agrees');
  // 2) محمد: يقفل الفاتورة الأولى بالكامل ويفضل له رصيد دائن 300، وبعدين فاتورة آجلة 1000
  await freeReturn('st',6,100);await tick(120);await settle();
  assert.equal(state().bal,-300);assert.deepEqual(inv(s1.id),{due:0,paid:500,credit:500},'first invoice fully settled');
  const s2=await creditSale(10);assert.equal(s2.total,1000);
  assert.equal(state().bal,700,'balance after the credit sale');
  assert.deepEqual(inv(s2.id),{due:700,paid:300,credit:300},'new credit sale settled from the prepaid credit');
  assert.deepEqual(await srvInv(s2.id),{due:700,paid:300,credit:300},'server agrees');
  // 3) أوفلاين: المرتجع يتسجل بس الفاتورة ماتتقفلش لحد المزامنة
  M.online(false);
  M.call(()=>{go('returns');snsFreeReturnForm('sale');snsFreeRet.lines=[{pid:'st',qty:1,price:100}];
    document.getElementById('fr_party').value='w1';document.getElementById('fr_mode').value='credit';document.getElementById('fr_wh').value='main';document.getElementById('fr_reason').value='مرتجع';});
  await M.evalJs('snsSaveFreeReturn()');try{M.call(()=>closeModal());}catch(_){}await tick(150);
  assert.equal(inv(s2.id).due,700,'not settled while offline');
  M.online(true);await settle();await tick(150);await settle();
  assert.deepEqual(inv(s2.id),{due:600,paid:400,credit:400},'settled after coming back online');
  assert.deepEqual(await srvInv(s2.id),{due:600,paid:400,credit:400});
  assert.equal(state().bal,600);assert.equal((await server()).bal,600,'server balance agrees');
  assert.equal(state().errs,'');
  console.log('PASS r183 customer credit settles open invoices by itself after sync (return on account → open invoice, prepaid credit → new credit sale), and waits while offline');
  process.exit(0);
})().catch(e=>{console.error(e);process.exit(1);});
