// r139: عيوب لقاها المراجع المستقل في r132–r138، وكل واحد بيفشل على الكود القديم:
// ١) نقص/فرق وزن على فاتورة شراء مدفوعة كان بيدخّل فلوس للدرج ماوصلتش → دلوقتي بيتساب رصيد ليك عند المورد.
// ٢) تقفيلة اليوم: الشيكات في جدول لوحدها، والمصروف للورش مفصول عن المصروف للموردين.
// ٣) الجرد: لو عدّيت الصنف تاني بعد ما اتباع منه، البرنامج بيسأل يحسب على رصيد إمتى.
// ٤) «شيكات لموردين تحت الصرف» التزام مش أصل. ٥) التدفق النقدي: صرف الشيكات تحصيل/سداد. ٦) اسم حساب الشيكات بيبان. ٧) سؤال طلبات المخازن بيقف يوم لو الميزة مش متركبة.
const assert=require('node:assert/strict'),fs=require('node:fs/promises');const plain=v=>JSON.parse(JSON.stringify(v));const r2=v=>Math.round(v*100)/100+0;
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const tick=(ms=30)=>new Promise(r=>setTimeout(r,ms));
(async()=>{const pg=await createAccountingDatabase();const apps=[];try{
  for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  await pg.exec(await fs.readFile('tools/fixtures/stock-reservations.sql.reference','utf8'));
  for(const f of ['sns-r75-stock-integrity.sql','sns-r76-supplier-finance.sql','sns-r117-cairo-date.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  const day=(await pg.query('select current_date::text d')).rows[0].d;
  const A=createShopApp(pg,ids.owner,'manager');apps.push(A);A.day(day);A.online(true);
  A.call(()=>{snsSetActivity('upholstery');db.branches=[{id:'main',name:'الرئيسي'}];db.settings.activeBranch='main';
    db.products=[{id:'gl',name:'غرا',unit:'كيلو',qty:0,bq:{main:0},cost:40,price:70,allowFraction:true},{id:'fm',name:'فوم أصفر',unit:'لوح',qty:20,bq:{main:20},cost:130,price:150}];
    db.suppliers=[{id:'s',name:'مصنع المحلة',phone:'01200000001',balance:0}];db.customers=[{id:'w',name:'ورشة الأمل',phone:'01100000001',balance:1000,openingBalance:1000,openingDate:today()}];
    db.cash=[{id:'open',type:'in',amount:20000,note:'رصيد أول',date:today(),acct:'cash'}];_rebuildProdIdx();_rebuildCustIdx();window.__asked=[];window.__answer=true;window.confirmBox=async t=>{window.__asked.push(String(t));return window.__answer;};});
  await A.sync();
  const settle=async(app=A)=>{await app.evalJs('snsWaitForSync(CURRENT_ORG)');await app.sync();};
  const srvSupplier=async()=>r2(+(await pg.query("select data from public.v2_records where org_id=$1 and kind='suppliers' and local_id='s'",[ids.mainShop])).rows[0].data.balance);

  // ١) فاتورة غرا 25 كيلو بـ40 مدفوعة كاش، وصل 23.5
  const buyPaid=async app=>{app.call(()=>{invoiceForm('purchase',null,'s');invLines=[{pid:'gl',qty:25,price:40}];renderInvLines();calcInv();const pm=document.getElementById('inv_pm');pm.value='cash';pm.dispatchEvent(new Event('change',{bubbles:true}));});
    await app.evalJs('saveInvoice()');try{app.call(()=>closeModal());}catch(_){}await settle(app);return app.call(()=>db.purchases.at(-1).id);};
  const short=async(app,id,arrived)=>{app.call(([id,arrived])=>{viewInvoice('purchase',id);document.querySelector('[data-purchase-shortage]').click();const f=document.querySelector('[data-shortage]');f.querySelector('[data-line="0"]').value=String(arrived);snsPurchaseShortageNext(f);},[id,arrived]);
    await app.evalJs('saveReturn()');try{app.call(()=>closeModal());}catch(_){}await settle(app);return plain(app.call(()=>db.returns.at(-1)));};
  const p1=await buyPaid(A);const cash1=A.call(()=>cashBalance());
  const rec=await short(A,p1,23.5);
  assert.equal(rec.keptAsCredit,60);
  let st=plain(A.call(()=>({cash:r2(cashBalance()),sup:r2(findSupplier('s').balance),stmt:snsPartyLedgerBalance('supplier',findSupplier('s')),balanced:fatTrialBalance('','').balanced})));
  assert.deepEqual([st.cash,st.sup,st.stmt,st.balanced,await srvSupplier()],[r2(cash1),-60,-60,true,-60],'drawer unchanged; the supplier owes you 60; statement and server agree');
  // المحاسب
  const C=createShopApp(pg,ids.accountant,'accountant');apps.push(C);C.day(day);C.online(true);await C.evalJs('pullV2()');C.call(()=>{window.confirmBox=async()=>true;});
  const p2=await buyPaid(A);await C.evalJs('pullV2()');const cashC=C.call(()=>cashBalance());const rec2=await short(C,p2,24);
  assert.equal(rec2.keptAsCredit,40);
  assert.deepEqual(plain(C.call(()=>[r2(cashBalance()),r2(findSupplier('s').balance)])),[r2(cashC),-100]);assert.equal(await srvSupplier(),-100,'server accepts the accountant');
  console.log('PASS short delivery on a PAID invoice: the drawer does not get money that never arrived; the difference stays as credit with the supplier (owner and accountant, server agrees)');

  // ٢) تقفيلة اليوم: الشيكات لوحدها
  await A.evalJs('pullV2()');
  const addCheque=async(dir,party,no,amount)=>{A.call(([dir,party,no,amount])=>{go('cheques');snsChequeForm(dir);const f=document.querySelector('[data-cheque-form]');f.elements.party.value=party;f.elements.no.value=no;f.elements.amount.value=String(amount);},[dir,party,no,amount]);
    await A.evalJs("snsSaveCheque(document.querySelector('[data-cheque-form]'))");await settle();return A.call(no=>snsChequeRows().find(r=>r.cheque.no===no).id,no);};
  const clear=async(id,acct)=>{A.call(([id,acct])=>{snsChequeClearForm(id);document.querySelector('[data-cheque-clear] select').value=acct;},[id,acct]);await A.evalJs("snsChequeClear(document.querySelector('[data-cheque-clear]'))");await settle();};
  await clear(await addCheque('in','w','9001',5000),'cash');await clear(await addCheque('out','s','9002',3000),'cash');
  const z=plain(A.call(()=>snsZPartyMoney(today())));assert.deepEqual([z.chequesClearedIn,z.chequesClearedOut],[5000,3000]);
  A.call(()=>go('zreport'));
  const zt=A.call(()=>document.querySelector('[data-z-cheques]')?.textContent||'');
  assert.match(zt,/شيكات ورش اتصرفت \(دخلت فلوس\)5,?000\.00/);assert.match(zt,/شيكات موردين اتصرفت \(طلعت فلوس\)3,?000\.00/);
  assert.doesNotMatch(A.call(()=>document.querySelector('[data-z-party-money]').textContent),/شيك/,'cheques are not inside the drawer table');
  console.log('PASS day close: cheques have their own table; cleared customer and supplier cheques are shown apart');

  // ٤) و٥) و٦)
  assert.equal(A.call(()=>fatClassifyAcct(snsAccountLabel('2150'))),'liability');assert.equal(A.call(()=>fatClassifyAcct(snsAccountLabel('1150'))),'asset');
  const cf=plain(A.call(()=>{const c=fatCashFlow(today(),today());return {sales:c.cats.sales.v,purch:c.cats.purch.v};}));
  assert.ok(cf.sales>=5000,'cleared customer cheque counts as a collection');assert.ok(cf.purch>=3000,'cleared supplier cheque counts as a purchase payment');
  assert.equal(A.call(()=>acctName('cheques')),'شيكات');
  console.log('PASS supplier cheques payable are a liability; cleared cheques count as collections/payments in the cash flow; the cheque account has a name');

  // ٣) الجرد: إعادة العد بعد ما اتباع
  A.call(()=>{go('stocktake');stkSet('fm',20);});
  A.call(()=>{const p=findProduct('fm');p.qty=17;p.bq.main=17;}); // اتباع 3
  A.call(()=>{window.__asked=[];window.__answer=true;});await A.evalJs("stkSet('fm',16)");await tick();
  assert.match(A.call(()=>window.__asked.at(-1)||''),/عدّيت «فوم أصفر» من جديد دلوقتي؟/);
  assert.equal(A.call(()=>_stkBase.fm),17,'recount → variance on the stock now (16 − 17 = −1)');
  A.call(()=>{stkReset();stkSet('fm',17);const p=findProduct('fm');p.qty=15;p.bq.main=15;window.__answer=false;});await A.evalJs("stkSet('fm',16)");await tick();
  assert.equal(A.call(()=>_stkBase.fm),17,'«only fixing the figure» keeps the first count stock');
  A.call(()=>{stkReset();});
  console.log('PASS stocktake: changing a counted figure after sales asks whether it is a fresh recount, and uses the right starting stock');

  // ٧) طلبات المخازن مش متركبة → مانسألش كل دقيقة
  A.call(()=>{window.__wr=0;const real=sb.rpc.bind(sb);sb.rpc=(n,a)=>n==='sns_warehouse_request'?(window.__wr++,Promise.resolve({data:null,error:{code:'PGRST202',message:'Could not find the function'}})):real(n,a);
    for(const k of Object.keys(localStorage))if(k.startsWith('snsWarehouseRequestsMissing:'))localStorage.removeItem(k);});
  await A.evalJs('snsPollOwnerRequests(true)');await A.evalJs('snsPollOwnerRequests(true)');await A.evalJs('snsPollOwnerRequests(true)');
  assert.equal(A.call(()=>window.__wr),1,'asked once, then waits a day');
  console.log('PASS owner request polling stops for a day when the server feature is not installed');
}finally{for(const a of apps)try{a.close();}catch(_){} await pg.close();}process.exit(0);})().catch(e=>{console.error(e);process.exit(1);});
