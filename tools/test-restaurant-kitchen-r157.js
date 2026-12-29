// r157 (فحص يوم المطعم): كل بيعة من الكاشير في مطعم/كافيه كانت بتوقف المزامنة.
// السبب: علامة المطبخ (kds) كانت بتتحط على الفاتورة بعد ما تتحفظ، فالكاشير كان بيبعت «تعديل» لفاتورة موجودة،
// والخادم بيرفض أي تعديل من الكاشير على فاتورة (SNS_SYNC_FORBIDDEN) — والمزامنة تقف للأبد.
// وكمان لما الكاشير (أو شاشة المطبخ بحساب كاشير) يحرّك الطلب «بيتحضّر/جاهز/اتقدم» كان نفس الرفض.
const assert=require('node:assert/strict');const fs=require('node:fs/promises');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const plain=v=>JSON.parse(JSON.stringify(v));const tick=(ms=60)=>new Promise(r=>setTimeout(r,ms));
(async()=>{const pg=await createAccountingDatabase();
  for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  await pg.exec(await fs.readFile('tools/fixtures/stock-reservations.sql.reference','utf8'));
  for(const f of ['sns-r75-stock-integrity.sql','sns-r76-supplier-finance.sql','sns-r117-cairo-date.sql','sns-r82-warehouse-availability.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  const day=(await pg.query('select current_date::text d')).rows[0].d;
  const A=createShopApp(pg,ids.owner,'manager');A.day(day);A.online(true);
  A.call(()=>{window.confirmBox=async()=>true;snsSetActivity('restaurant');Object.assign(db.settings,{vat:14,posVat:true,cashierMustShift:false});
    db.products=[{id:'bun',name:'عيش برجر',unit:'قطعة',qty:100,bq:{main:100},cost:3,price:0,itemType:'raw'},{id:'meat',name:'لحمة',unit:'كيلو',qty:10,bq:{main:10},cost:400,price:0,itemType:'raw'},
      {id:'brg',name:'برجر',unit:'قطعة',qty:0,cost:0,price:120,components:[{pid:'bun',qty:1},{pid:'meat',qty:0.15}],itemType:'menu'},{id:'cola',name:'كولا',unit:'كانز',qty:48,bq:{main:48},cost:12,price:25}];_rebuildProdIdx();});
  await A.evalJs('snsWaitForSync(CURRENT_ORG)');await A.sync();
  const C=createShopApp(pg,ids.cashier,'cashier');C.day(day);C.online(true);await C.evalJs('pullV2()');C.call(()=>{window.confirmBox=async()=>true;window.printThermal=()=>{};db.settings.cashierMustShift=false;});
  const sell=()=>C.call(()=>{go('pos');cart=[];setOrderType('dinein');posTap('brg');posTap('brg');posTap('cola');renderCart();const p=document.getElementById('posPay');p.value='cash';p.dispatchEvent(new Event('change',{bubbles:true}));
    const n=db.sales.length;posCheckout();try{closeModal();}catch(_){}return db.sales.length>n?db.sales.at(-1).id:null;});
  const id=sell();assert.ok(id,'sale made');
  await C.evalJs('snsWaitForSync(CURRENT_ORG)');
  await C.sync();// كان بيرمي SNS_SYNC_FORBIDDEN
  const srv=async sid=>(await pg.query("select data from public.v2_records where org_id=$1 and kind='sales' and local_id=$2",[ids.mainShop,sid])).rows[0]?.data;
  const onServer=await srv(id);assert.ok(onServer,'the sale is on the server');assert.equal(onServer.kds?.status,'new','the kitchen mark goes up with the sale itself');
  // المكونات اتخصمت على الخادم
  const prod=async pid=>+(await pg.query("select data->>'qty' q from public.v2_records where org_id=$1 and kind='products' and local_id=$2",[ids.mainShop,pid])).rows[0].q;
  assert.equal(await prod('bun'),98);assert.equal(Math.round(await prod('meat')*100)/100,9.7);assert.equal(await prod('cola'),47);
  // الكاشير (أو شاشة المطبخ بحسابه) بيحرّك الطلب: المزامنة ماتقفش، والطلب يختفي من المطبخ لما يتقدم
  C.call(id=>{fatKdsAdvance(id);fatKdsAdvance(id);},id);
  assert.equal(C.call(id=>fatKdsList().find(s=>s.id===id)?.kds.status,id),'ready');
  C.call(id=>fatKdsAdvance(id),id);assert.equal(C.call(id=>fatKdsList().some(s=>s.id===id),id),false,'served leaves the kitchen list');
  await C.evalJs('snsWaitForSync(CURRENT_ORG)');await C.sync();
  assert.equal(C.call(()=>V2_CONFLICT_ORG),null);
  // بيعة تانية بعد كده بتعدّي عادي
  const id2=sell();await C.evalJs('snsWaitForSync(CURRENT_ORG)');await C.sync();assert.ok(await srv(id2),'next sale reaches the server');
  // المالك بيحرّك الطلب: بيتسجل على الفاتورة نفسها ويوصل للخادم
  await A.evalJs('pullV2()');A.call(id=>{fatKdsAdvance(id);fatKdsAdvance(id);},id2);await A.evalJs('snsWaitForSync(CURRENT_ORG)');await A.sync();
  assert.equal((await srv(id2)).kds.status,'ready','owner status saved on the invoice');
  assert.deepEqual([...(C.errors||[]),...(A.errors||[])],[]);
  console.log('PASS r157 restaurant kitchen: a cashier sale reaches the server with its kitchen mark and its recipe ingredients deducted, the cashier moving orders through the kitchen never stops the sync, served orders leave the list, the owner\'s status changes are saved on the invoice');
  process.exit(0);
})().catch(e=>{console.error(e);process.exit(1);});
