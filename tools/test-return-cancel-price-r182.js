// r182 (بلاغ التقوى 31/12): مرتجع من غير فاتورة (صنف بالقطعة) اتكتب سعره غلط (650 بدل 65 للمتر) → «إلغاء المرتجع» فتح فاتورة عكسية بسعر الصنف (65)
// بدل سعر المرتجع، فالإلغاء رجّع 650 بس من 6500 والعميل فضل له 5850 رصيد زيادة. لازم الفاتورة العكسية = قيمة المرتجع بالظبط وعلى نفس الحساب.
// (أصل الملف r166: إلغاء مرتجع البيع (للمدير) بفاتورة عكسية: المخزون والرصيد والدرج يرجعوا زي ما كانوا، والخادم يقبل، والمرتجع يبان «ملغي».
// 1) مرتجع من غير فاتورة على الحساب (زي «عد غلط» عند التقوى، ومرتجع الاستبدال كمان)  2) مرتجع من فاتورة كاش برد فلوس  3) قماش من فاتورة (قصّة مرتجعة)  4) البضاعة اتباعت ← ممنوع  5) الكاشير مايشوفش الزرار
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
  // 1) زي التقوى: 10 قطع اتكتب سعرها 380 بدل 38 → مرتجع 3800 على الحساب
  const r=await freeReturn('st',10,380);assert.equal(r.total,3800);assert.equal(state().bal,-3800);assert.equal(state().st,60);
  const sales0=M.call(()=>db.sales.length),drawer0=state().drawer;
  // اللي حصل عندهم: فتح الإلغاء، غيّر السعر لسعر الصنف وطريقة الدفع لنقدي، وضغط إتمام البيع
  M.call(()=>{go('pos');cart=[];});await M.evalJs(`snsReverseReturn(${JSON.stringify(r.id)})`);
  M.call(()=>{cart[0].price=38;renderCart();const p=document.getElementById('posPay');p.value='cash';p.dispatchEvent(new Event('change',{bubbles:true}));posCheckout();try{closeModal();}catch(_){}});
  await tick();await settle();
  assert.equal(M.call(()=>db.sales.length),sales0,'a changed cancelling sale is refused');
  assert.equal(state().bal,-3800,'customer balance untouched');assert.equal(state().drawer,drawer0,'drawer untouched');assert.equal(state().st,60);
  assert.match(M.call(()=>document.getElementById('toast')?.textContent||''),/لازم تبقى بنفس قيمته/);
  // الطريقة الصح: الإلغاء زي ما هو (3800 على الحساب)، وبعدين مرتجع جديد بالسعر الصح
  M.call(()=>{cart=[];renderCart();});
  const c=await cancel(r.id);
  assert.deepEqual(c.cart,[['st',10,380,r.id]]);assert.equal(c.pay,'credit');
  const sale=plain(M.call(()=>db.sales.at(-1)));
  assert.equal(sale.total,3800,'reversal sale total equals the return total');assert.equal(sale.payMethod,'credit');
  assert.equal(state().bal,0,'customer balance back to zero');assert.equal(state().st,50,'stock back');assert.equal(state().drawer,drawer0,'drawer untouched');
  const r2nd=await freeReturn('st',10,38);assert.equal(r2nd.total,380);assert.equal(state().bal,-380);assert.equal(state().st,60);
  // 2) قماش بالمتر سعره اتكتب غلط: الفاتورة العكسية لازم تتحسب بسعر المرتجع مش بسعر المتر الحالي
  const rq=await freeReturn('qt',2,1400);assert.equal(rq.total,2800);
  const balQ=state().bal;
  const cq=await cancel(rq.id);
  const sq=plain(M.call(()=>db.sales.at(-1)));
  assert.equal(sq.total,2800,'fabric reversal uses the return price');assert.equal(state().bal,balQ+2800,'fabric reversal back on account');
  assert.equal(state().errs,'');
  const srv=await server();assert.equal(srv.bal,state().bal,'server agrees on balance');assert.equal(srv.st,state().st,'server agrees on stock');
  console.log('PASS r182 a return-cancelling sale must match the return exactly (changed price/payment refused), mispriced fabric returns reverse at the return price');
  process.exit(0);
})().catch(e=>{console.error(e);process.exit(1);});
