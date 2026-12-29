// r172: إلغاء مرتجع المورد (للمدير) بفاتورة شراء عكسية: المخزون ورصيد المورد يرجعوا زي ما كانوا، والخادم يقبل، والمرتجع يبان «ملغي».
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const plain=v=>JSON.parse(JSON.stringify(v));
(async()=>{const pg=await createAccountingDatabase();
  for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  await pg.exec(await fs.readFile('tools/fixtures/stock-reservations.sql.reference','utf8'));
  for(const f of ['sns-r75-stock-integrity.sql','sns-r76-supplier-finance.sql','sns-r117-cairo-date.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  const day=(await pg.query('select current_date::text d')).rows[0].d;
  const M=createShopApp(pg,ids.owner,'manager');M.day(day);M.online(true);
  M.call(()=>{snsSetActivity('upholstery');db.branches=[{id:'main',name:'الرئيسي'}];db.settings.activeBranch='main';
    db.products=[{id:'fm',name:'فوم كحلي 5 سم | 120×200 سم | كثافة 30',unit:'قطعة',cat:'فوم',qty:0,bq:{main:0},cost:0,price:600},{id:'gl',name:'جالون كولة 3 كيلو',unit:'قطعة',cat:'إكسسوارات',qty:0,bq:{main:0},cost:0,price:340}];
    db.suppliers=[{id:'s1',name:'رافت لبن',phone:'01200000001',balance:0}];db.customers=[];db.banks=[];
    db.cash=[{id:'open',type:'in',amount:20000,desc:'رصيد أول',date:today(),acct:'cash'}];_rebuildProdIdx();window.confirmBox=async()=>true;});
  await M.sync();const settle=async()=>{await M.evalJs('snsWaitForSync(CURRENT_ORG)');await M.sync();};
  const state=()=>plain(M.call(()=>({fm:findProduct('fm').qty,gl:findProduct('gl').qty,sup:findSupplier('s1').balance,cash:cashBalance(),bal:fatTrialBalance('','').balanced})));
  // شراء آجل: 10 فوم × 450 + 6 جالون × 250
  M.call(()=>{invoiceForm('purchase',null,'s1');invLines=[{pid:'fm',qty:10,price:450},{pid:'gl',qty:6,price:250}];renderInvLines();calcInv();
    const pm=document.getElementById('inv_pm');pm.value='credit';pm.dispatchEvent(new Event('change',{bubbles:true}));});
  await M.evalJs('saveInvoice()');try{M.call(()=>closeModal());}catch(_){}await settle();
  const pur=plain(M.call(()=>db.purchases.at(-1)));const s0=state();assert.deepEqual([s0.fm,s0.gl,s0.sup],[10,6,6000]);
  // مرتجع للمورد: 3 فوم + 2 جالون
  M.call(id=>{returnForm('purchase',id);retLines[0].ret=3;retLines[1].ret=2;calcRet();},pur.id);await M.evalJs('saveReturn()');try{M.call(()=>closeModal());}catch(_){}await settle();
  const r=plain(M.call(()=>db.returns.at(-1)));const s1=state();assert.equal(r.type,'purchase');assert.deepEqual([s1.fm,s1.gl,s1.sup],[7,4,4150]);
  // الزرار ظاهر للمدير في شاشة المرتجعات
  M.call(()=>go('returns'));assert.ok(M.call(id=>!!document.querySelector(`[data-ret-cancel="${id}"]`),r.id),'cancel button on the supplier return');
  // إلغاء ← فاتورة شراء عكسية متجهزة ← حفظ
  await M.evalJs(`snsReverseReturn(${JSON.stringify(r.id)})`);
  const form=plain(M.call(()=>({kind:invKind,lines:invLines.map(l=>[l.pid,l.qty,l.price,l.revRet]),party:document.getElementById('inv_party')?.value,pm:document.getElementById('inv_pm')?.value})));
  assert.equal(form.kind,'purchase');assert.deepEqual(form.lines,[['fm',3,450,r.id],['gl',2,250,r.id]]);assert.equal(form.party,'s1');assert.equal(form.pm,'credit');
  await M.evalJs('saveInvoice()');try{M.call(()=>closeModal());}catch(_){}await settle();
  const s2=state();assert.deepEqual([s2.fm,s2.gl,s2.sup,s2.cash,s2.bal],[10,6,6000,s0.cash,true],'everything back as before the return');
  const srv=async(k,id)=>(await pg.query(`select data from v2_records where kind=$1 and local_id=$2`,[k,id])).rows[0].data;
  assert.equal(+(await srv('suppliers','s1')).balance,6000,'server supplier balance');assert.equal(+(await srv('products','fm')).qty,10,'server stock');
  M.call(()=>go('returns'));assert.match(M.call(()=>document.querySelector('[data-ret-cancelled]')?.textContent||''),/ملغي بفاتورة/);
  assert.match(M.call(id=>snsReturnReversalPlan(db.returns.find(x=>x.id===id)).error||'',r.id),/اتلغى/,'cannot cancel twice');
  // الكاشير مايشوفش الزرار
  M.call(()=>{CURRENT_ROLE='cashier';db.settings.role='cashier';});assert.equal(M.call(id=>snsReturnActionsHtml(db.returns.find(x=>x.id===id)),r.id).includes('data-ret-cancel='),false);
  M.call(()=>{CURRENT_ROLE='manager';db.settings.role='manager';});
  assert.deepEqual(M.errors||[],[]);console.log('purchase return cancel r172 OK');process.exit(0);
})().catch(e=>{console.error(e);process.exit(1);});
