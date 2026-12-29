// r166: إلغاء مرتجع البيع (للمدير) بفاتورة عكسية: المخزون والرصيد والدرج يرجعوا زي ما كانوا، والخادم يقبل، والمرتجع يبان «ملغي».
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
  const s0=state();
  // 1) مرتجع من غير فاتورة على الحساب: 8 قطع ستارة × 38
  M.call(()=>{go('returns');snsFreeReturnForm('sale');snsFreeRet.lines=[{pid:'st',qty:8,price:38}];
    document.getElementById('fr_party').value='w1';document.getElementById('fr_mode').value='credit';document.getElementById('fr_wh').value='main';document.getElementById('fr_reason').value='عد غلط';});
  await M.evalJs('snsSaveFreeReturn()');try{M.call(()=>closeModal());}catch(_){}await settle();
  const r1=plain(M.call(()=>db.returns.at(-1)));assert.equal(r1.total,304);
  assert.deepEqual(state().st,58);assert.equal(state().bal,-304);
  const c1=await cancel(r1.id);assert.deepEqual(c1.cart,[['st',8,38,r1.id]]);assert.equal(c1.pay,'credit');assert.equal(c1.cust,'w1');
  assert.equal(state().st,50,'stock back');assert.equal(state().bal,0,'balance back');assert.deepEqual(await server(),{st:50,qt:30,bal:0},'server agrees');
  M.call(()=>go('returns'));assert.match(M.call(()=>document.querySelector('[data-ret-cancelled]')?.textContent||''),/ملغي بفاتورة/);
  M.call(()=>{go('pos');cart=[];});await M.evalJs(`snsReverseReturn(${JSON.stringify(r1.id)})`);assert.equal(M.call(()=>cart.length),0,'cannot cancel twice');
  // 2) فاتورة كاش 3 قطع، مرتجع 1 برد فلوس من الدرج، ثم إلغاء
  M.call(()=>{go('pos');cart=[{lid:uid(),pid:'st',qty:3}];renderCart();const p=document.getElementById('posPay');p.value='cash';p.dispatchEvent(new Event('change',{bubbles:true}));posCheckout();try{closeModal();}catch(_){}});await tick();await settle();
  const sale=plain(M.call(()=>db.sales.at(-1)));const d0=state().drawer;
  M.call(id=>{returnForm('sale',id);retLines[0].ret=1;calcRet();const rr=document.getElementById('retReason');if(rr){if(![...rr.options].some(x=>x.value==='عيب'))rr.add(new Option('عيب','عيب'));rr.value='عيب';}},sale.id);
  await M.evalJs('saveReturn()');try{M.call(()=>closeModal());}catch(_){}await settle();
  const r2=plain(M.call(()=>db.returns.at(-1)));assert.equal(state().drawer,d0-38);
  const c2=await cancel(r2.id);assert.equal(c2.pay,'cash');assert.equal(state().drawer,d0,'drawer back');assert.equal(state().st,47);
  // 3) قماش: بيع 3 م، مرتجع 3 م (بتتسجل قصّة)، إلغاء ← القصّة تتباع
  M.call(()=>{go('pos');cart=[];posTap('qt');const i=document.getElementById('up_pick_amount');i.value='3';i.dispatchEvent(new Event('input',{bubbles:true}));upholsteryConfirm();
    const s=document.getElementById('posCustomer');s.value='w1';s.dispatchEvent(new Event('change',{bubbles:true}));const p=document.getElementById('posPay');p.value='credit';p.dispatchEvent(new Event('change',{bubbles:true}));posCheckout();try{closeModal();}catch(_){}});
  await tick();await settle();const fs3=plain(M.call(()=>db.sales.at(-1)));assert.equal(fs3.total,420);
  M.call(id=>{returnForm('sale',id);retLines[0].ret=3;calcRet();const rr=document.getElementById('retReason');if(rr){if(![...rr.options].some(x=>x.value==='عيب'))rr.add(new Option('عيب','عيب'));rr.value='عيب';}},fs3.id);
  await M.evalJs('saveReturn()');try{M.call(()=>closeModal());}catch(_){}await settle();
  const r3=plain(M.call(()=>db.returns.at(-1)));const cut=r3.items[0].remnantIds?.[0]||'qt';
  const b3=state().bal;const c3=await cancel(r3.id);assert.equal(c3.cart[0][0],cut);assert.equal(c3.cart[0][1],3);
  assert.equal(state().bal,b3+420,'credit restored');assert.equal(M.call(id=>findProduct(id).qty,cut),cut==='qt'?27:0,'the returned cut is sold again');
  // 4) مرتجع اتباعت بضاعته ← ممنوع
  M.call(()=>{go('returns');snsFreeReturnForm('sale');snsFreeRet.lines=[{pid:'st',qty:2,price:38}];
    document.getElementById('fr_party').value='w1';document.getElementById('fr_mode').value='credit';document.getElementById('fr_wh').value='main';document.getElementById('fr_reason').value='تجربة';});
  await M.evalJs('snsSaveFreeReturn()');try{M.call(()=>closeModal());}catch(_){}await settle();
  const r4=plain(M.call(()=>db.returns.at(-1)));
  M.call(()=>{const p=findProduct('st');window._snsKeep=[p.qty,{...p.bq}];p.qty=1;p.bq={main:1};});
  assert.match(M.call(id=>snsReturnReversalPlan(db.returns.find(r=>r.id===id)).error||'',r4.id),/اتباعت/);
  M.call(()=>{const p=findProduct('st');p.qty=window._snsKeep[0];p.bq=window._snsKeep[1];});
  // مرتجع استبدال كمان يتلغي (عند التقوى «عد غلط» كان استبدال)
  assert.equal(M.call(id=>snsReturnReversalPlan({...db.returns.find(r=>r.id===id),exchange:true}).error||'',r4.id),'');
  // 5) الكاشير مايشوفش زرار الإلغاء
  M.call(()=>{CURRENT_ROLE='cashier';db.settings.role='cashier';});assert.equal(M.call(id=>snsReturnActionsHtml(db.returns.find(r=>r.id===id)),r4.id),'');
  M.call(()=>{CURRENT_ROLE='manager';db.settings.role='manager';});
  assert.deepEqual(M.errors||[],[]);console.log('return cancel r166 OK');process.exit(0);
})().catch(e=>{console.error(e);process.exit(1);});
