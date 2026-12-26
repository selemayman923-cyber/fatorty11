// r138 (المرحلة 4 — من غير نت): بيع ومرتجع وتحصيل وشيك وأنت أوفلاين، وبعدين ترجع أونلاين.
// لازم مفيش حاجة تتكرر أو تضيع: نفس عدد الفواتير والمرتجعات وحركات الخزنة على الخادم، والأرصدة = الكشف = الخادم.
const assert=require('node:assert/strict'),fs=require('node:fs/promises');const plain=v=>JSON.parse(JSON.stringify(v));const r2=v=>Math.round(v*100)/100+0;
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const tick=(ms=40)=>new Promise(r=>setTimeout(r,ms));
(async()=>{const pg=await createAccountingDatabase();const apps=[];try{
  for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  await pg.exec(await fs.readFile('tools/fixtures/stock-reservations.sql.reference','utf8'));
  for(const f of ['sns-r75-stock-integrity.sql','sns-r76-supplier-finance.sql','sns-r117-cairo-date.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  const day=(await pg.query('select current_date::text d')).rows[0].d;
  const A=createShopApp(pg,ids.owner,'manager');apps.push(A);A.day(day);A.online(true);
  A.call(()=>{snsSetActivity('upholstery');db.branches=[{id:'main',name:'الرئيسي'}];db.settings.activeBranch='main';
    db.products=[{id:'fm',name:'فوم أصفر',unit:'لوح',qty:50,bq:{main:50},cost:130,price:150}];
    db.customers=[{id:'w',name:'ورشة الأمل',phone:'01100000001',balance:0}];
    db.cash=[{id:'open',type:'in',amount:5000,note:'رصيد أول',date:today(),acct:'cash'}];_rebuildCustIdx();_rebuildProdIdx();
    window.confirmBox=async()=>true;window.fatAskAccount=async()=>'cash';window.promptBox=async()=>'';window.printThermal=()=>{};});
  await A.sync();
  const sell=(pay,q)=>A.call(([pay,q])=>{go('pos');cart=[];posTap('fm');cart.at(-1).qty=q;renderCart();const s=document.getElementById('posCustomer');s.value='w';s.dispatchEvent(new Event('change',{bubbles:true}));
    const p=document.getElementById('posPay');p.value=pay;p.dispatchEvent(new Event('change',{bubbles:true}));const n=db.sales.length;posCheckout();try{closeModal();}catch(_){}return db.sales.length>n?db.sales.at(-1).id:null;},[pay,q]);

  // أوفلاين
  A.online(false);
  const s1=sell('cash',3);await tick();const s2=sell('credit',4);await tick();
  assert.ok(s1&&s2,'sales work offline');
  A.call(id=>{returnForm('sale',id);retLines[0].ret=1;calcRet();const r=document.getElementById('retReason');if(r){r.add(new Option('عيب','عيب'));r.value='عيب';}},s1);await A.evalJs('saveReturn()');try{A.call(()=>closeModal());}catch(_){}
  await A.evalJs("snsSettleParty('sale','w',{preset:{amount:200,account:'cash'}})");try{A.call(()=>closeModal());}catch(_){}
  A.call(()=>{go('cheques');snsChequeForm('in');const f=document.querySelector('[data-cheque-form]');f.elements.no.value='777';f.elements.amount.value='150';});
  await A.evalJs("snsSaveCheque(document.querySelector('[data-cheque-form]'))");
  const local=plain(A.call(()=>({sales:db.sales.length,returns:db.returns.length,cash:db.cash.length,bal:r2(findCustomer('w').balance),drawer:r2(cashBalance()),qty:findProduct('fm').qty})));
  assert.deepEqual([local.sales,local.returns,local.bal,local.drawer,local.qty],[2,1,250,5500,44],'offline: 2 sales, 1 return; balance 600 − 200 − 150 = 250; drawer 5000 + 450 − 150 + 200 = 5500');
  assert.equal((await pg.query("select count(*)::int n from public.v2_records where org_id=$1 and kind='sales'",[ids.mainShop])).rows[0].n,0,'nothing reached the server yet');
  console.log('PASS offline: sale (cash and credit), return, collection and a cheque all work on the device');

  // أونلاين تاني: مزامنة مرتين، ومفيش تكرار
  A.online(true);await A.evalJs('save()');await A.evalJs('snsWaitForSync(CURRENT_ORG)');await A.sync();await A.evalJs('save()');await A.sync();
  const count=async kind=>(await pg.query('select count(*)::int n from public.v2_records where org_id=$1 and kind=$2',[ids.mainShop,kind])).rows[0].n;
  const srvCustomer=r2(+(await pg.query("select data from public.v2_records where org_id=$1 and kind='customers' and local_id='w'",[ids.mainShop])).rows[0].data.balance);
  const srvProduct=+(await pg.query("select data from public.v2_records where org_id=$1 and kind='products' and local_id='fm'",[ids.mainShop])).rows[0].data.qty;
  assert.deepEqual([await count('sales'),await count('returns'),await count('cash'),srvCustomer,srvProduct],[2,1,local.cash,250,44],'server: exactly the same records once each, same balance and stock');
  assert.equal(A.call(()=>(snsReadOutbox?.()||[]).length),0);
  const after=plain(A.call(()=>({bal:r2(findCustomer('w').balance),stmt:snsPartyLedgerBalance('customer',findCustomer('w')),drawer:r2(cashBalance()),balanced:fatTrialBalance('','').balanced})));
  assert.deepEqual(after,{bal:250,stmt:250,drawer:5500,balanced:true});
  // جهاز تاني يشوف نفس الحاجة
  const B=createShopApp(pg,ids.owner,'manager');apps.push(B);B.day(day);B.online(true);await B.evalJs('pullV2()');
  assert.deepEqual(plain(B.call(()=>[db.sales.length,db.returns.length,r2(findCustomer('w').balance),r2(cashBalance()),findProduct('fm').qty])),[2,1,250,5500,44]);
  console.log('PASS back online: everything reaches the server exactly once (no duplicates, nothing lost); balance = statement = server; a second device sees the same');
}finally{for(const a of apps)try{a.close();}catch(_){} await pg.close();}process.exit(0);})().catch(e=>{console.error(e);process.exit(1);});
