// r174: لوحة تحكم المالك بتنبّه لو رصيد عميل/مورد مش مطابق للكشف، أو عميل عنده رصيد مقدّم وفواتيره لسه مفتوحة
// (عند التقوى: فاتورة آجل اتسجلت من غير ما تتزوّد على رصيد العميل على إصدار قديم، ومحدش شاف لحد ما اتعمل فحص).
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
(async()=>{const pg=await createAccountingDatabase();
  for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  const day=(await pg.query('select current_date::text d')).rows[0].d;
  const A=createShopApp(pg,ids.owner,'manager');A.day(day);A.online(true);
  A.call(()=>{snsSetActivity('upholstery');db.branches=[{id:'main',name:'الفرع الرئيسي'}];db.settings.activeBranch='main';
    db.products=[{id:'fm',name:'فوم أصفر',unit:'لوح',qty:500,bq:{main:500},cost:100,price:330}];
    db.customers=[{id:'o',name:'عمر',phone:'',balance:0},{id:'m',name:'مصطفى',phone:'',balance:0},{id:'k',name:'كريم',phone:'',balance:0}];
    db.cash=[{id:'open',type:'in',amount:50000,desc:'رصيد أول',date:today(),acct:'cash'}];_rebuildCustIdx();_rebuildProdIdx();
    window.fatAskAccount=async()=>'cash';window.printThermal=()=>{};});
  await A.sync();const settle=async()=>{await A.evalJs('snsWaitForSync(CURRENT_ORG)');await A.sync();};
  const sell=(cid,q)=>A.call(([cid,q])=>{window.confirmBox=async()=>false;go('pos');cart=[{lid:uid(),pid:'fm',qty:q}];renderCart();const s=document.getElementById('posCustomer');s.value=cid;s.dispatchEvent(new Event('change',{bubbles:true}));
    const p=document.getElementById('posPay');p.value='credit';p.dispatchEvent(new Event('change',{bubbles:true}));posCheckout();try{closeModal();}catch(_){}},[cid,q]);
  // عمر: مقدم 1000 وبعدين فاتورة آجل 660 مش متقفلة من المقدم
  A.call(()=>{window.confirmBox=async()=>true;window.promptBox=async()=>'1000';});await A.evalJs(`snsSettleParty('sale','o')`);await settle();
  // r183: الإصدار الجديد بيقفلها لوحده — هنا بنمثّل فاتورة جاية من إصدار قديم أو جهاز تاني (مااتقفلتش)
  A.call(()=>{window._r174q=window.snsQueueCreditApply;window.snsQueueCreditApply=()=>{};});
  sell('o',2);await settle();
  A.call(()=>{window.snsQueueCreditApply=window._r174q;});
  // مصطفى: فاتورتين آجل، والرصيد المحفوظ ناقص 330 (زي اللي حصل)
  sell('m',1);sell('m',2);await settle();A.call(()=>{findCustomer('m').balance-=330;save();});await settle();
  sell('k',1);await settle(); // كريم سليم
  const card=()=>A.call(()=>{go('dashboard');const c=document.querySelector('[data-drift]');return c?{text:c.textContent.replace(/\s+/g,' '),ids:[...c.querySelectorAll('[data-drift-party]')].map(b=>b.dataset.driftParty).sort().join(',')}:null;});
  const c1=card();assert.ok(c1,'card shown');assert.equal(c1.ids,'m,o');assert.match(c1.text,/حسابات محتاجة مراجعة \(2\)/);assert.match(c1.text,/مصطفى · الرصيد 660\.00/);assert.match(c1.text,/الكشف 990\.00/);assert.match(c1.text,/عمر · فواتير مفتوحة 660\.00/);
  // الزرار بيفتح الكشف
  A.call(()=>document.querySelector('[data-drift-party="m"]').click());assert.match(A.call(()=>document.getElementById('modal')?.textContent||''),/صحّح الرصيد على الكشف/);try{A.call(()=>closeModal());}catch(_){}
  // الكاشير مايشوفش
  const C=createShopApp(pg,ids.cashier,'cashier');C.day(day);C.online(true);await C.evalJs('pullV2()');
  assert.equal(C.call(()=>{go('dashboard');return !!document.querySelector('[data-drift]');}),false);
  // المالك يصلّح: الكارت يختفي
  A.call(()=>{window.confirmBox=async()=>true;});await A.evalJs(`snsAlignPartyBalance('customer','m')`);try{A.call(()=>closeModal());}catch(_){}
  A.call(()=>snsApplyPartyCredit('customer','o',{quiet:true}));await settle();
  assert.equal(card(),null,'card gone after fixing');
  assert.deepEqual(A.errors||[],[]);assert.deepEqual(C.errors||[],[]);
  console.log('PASS r174: owner dashboard lists balances that differ from the statement and customers with credit and open invoices; opens the statement; cashier never sees it; gone once fixed');
  process.exit(0);
})().catch(e=>{console.error(e);process.exit(1);});
