// r165: حجز القماش لحد 90 يوم بالأيام، وتسليمه على دفعات بالمتر: الكاشير يحجز 7.25 م لـ 60 يوم بعربون 300، ويسلّم 4 م وبعدين 3.25 م.
// المخزون ينزل بس عند التسليم، المتاح للبيع يقل بالمحجوز، والعربون يتخصم من الفاتورة، والكشف = الرصيد = الخادم.
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const plain=v=>JSON.parse(JSON.stringify(v));const tick=(ms=40)=>new Promise(r=>setTimeout(r,ms));
(async()=>{const pg=await createAccountingDatabase();
  for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  await pg.exec(await fs.readFile('tools/fixtures/stock-reservations.sql.reference','utf8'));
  for(const f of ['sns-r75-stock-integrity.sql','sns-r76-supplier-finance.sql','sns-r117-cairo-date.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  const day=(await pg.query('select current_date::text d')).rows[0].d;
  const M=createShopApp(pg,ids.owner,'manager');M.day(day);M.online(true);
  M.call(()=>{snsSetActivity('upholstery');db.branches=[{id:'main',name:'الرئيسي'}];db.settings.activeBranch='main';
    db.products=[{id:'qt',name:'قطيفة بيج',unit:'متر',cat:'أقمشة',qty:30,bq:{main:30},cost:80,price:140,upholstery:{kind:'fabric',family:'قطيفة',color:'بيج',roll:'R-1',widthCm:140}}];
    db.customers=[{id:'w1',name:'ورشة الأمل',phone:'01100000001',balance:0}];db.banks=[];
    _rebuildCustIdx();_rebuildProdIdx();window.confirmBox=async()=>true;window.fatAskAccount=async()=>'cash';window.printThermal=()=>{};});
  await M.sync();
  const C=createShopApp(pg,ids.cashier,'cashier');C.day(day);C.online(true);await C.hydrateFromDatabase();
  C.call(()=>{migrate();window.confirmBox=async()=>true;window.fatAskAccount=async()=>'cash';window.printThermal=()=>{};db.settings.cashierMustShift=false;});
  const settle=async app=>{await app.evalJs('snsWaitForSync(CURRENT_ORG)');await app.sync();};
  // 1) الكاشير يقص 7.25 م من الـ picker ويحجزها بعربون 300
  C.call(()=>{go('pos');cart=[];posTap('qt');const i=document.getElementById('up_pick_amount');i.value='7.25';i.dispatchEvent(new Event('input',{bubbles:true}));
    (document.getElementById('up_pick_add')||{click:()=>upholsteryConfirm()}).click();renderCart();
    const s=document.getElementById('posCustomer');s.value='w1';s.dispatchEvent(new Event('change',{bubbles:true}));snsOpenStockHold();const f=document.querySelector('#modal form');f.elements.advance.value='300';f.elements.days.value='60';});
  await C.evalJs("snsSaveStockHold(document.querySelector('#modal form'))");await settle(C);
  const h=plain(C.call(()=>{const h=db.heldSales.at(-1);return h&&{id:h.id,status:snsStockHoldStatus(h),dep:h.deposit?.amount,qty:h.stock?.[0]?.qty,p:findProduct('qt').qty};}));
  assert.ok(h,'reservation saved');assert.equal(C.call(hid=>{const x=db.heldSales.find(r=>r.id===hid);return Math.round((new Date(x.expiresAt)-new Date(x.at))/864e5);},h.id),60,'60 days');assert.equal(h.status,'active');assert.equal(h.dep,300);assert.equal(h.qty,7.25);assert.equal(h.p,30,'stock not deducted at reservation');
  assert.equal(C.call(()=>snsWarehouseSellable(findProduct('qt'),'main')),22.75,'sellable drops by the reserved metres');
  // 2) تسليم 4 م وبعدين الباقي 3.25 م
  for(const q of [4,3.25]){
    C.call(([hid,q])=>{go('pos');cart=[];snsStockHoldShipmentForm(hid);const i=document.querySelector('#modal [data-line]');if(!i||i.type==='checkbox')throw Error('fabric line cannot be split');i.value=String(q);
      snsResumeStockHold(hid,document.querySelector('#modal form'));if(!cart.length||cart[0].qty!==q||cart[0].measure?.amount!==q)throw Error('shipment cart '+JSON.stringify(cart.map(l=>[l.qty,l.measure])));const s=document.getElementById('posCustomer');if(s&&!s.value){s.value='w1';s.dispatchEvent(new Event('change',{bubbles:true}));}
      const p=document.getElementById('posPay');p.value='cash';p.dispatchEvent(new Event('change',{bubbles:true}));posCheckout();try{closeModal();}catch(_){}},[h.id,q]);
    await tick(80);await settle(C);
    if(q===4)assert.deepEqual(plain(C.call(hid=>{const x=db.heldSales.find(r=>r.id===hid);return [snsStockHoldStatus(x),x.remaining,findProduct('qt').qty,snsWarehouseSellable(findProduct('qt'),'main')];},h.id)),['active',[3.25],26,22.75],'after 4 m: 3.25 still reserved');}
  const end=plain(C.call(hid=>{const x=db.heldSales.find(r=>r.id===hid);const sales=db.sales.filter(s=>!s.voided);
    return {status:snsStockHoldStatus(x),qty:findProduct('qt').qty,bq:findProduct('qt').bq,sales:sales.length,total:sales.reduce((t,s)=>t+s.total,0),adv:sales.reduce((t,s)=>t+(+s.stockHoldAdvance||0),0),bal:findCustomer('w1').balance};},h.id));
  console.log(JSON.stringify(end));
  assert.equal(end.status,'sold');assert.equal(end.qty,22.75);assert.deepEqual(end.bq,{main:22.75});assert.equal(end.sales,2);assert.equal(end.total,1015);assert.equal(end.adv,300);
  const server=(await pg.query(`select data->>'qty' q from v2_records where kind='products' and local_id='qt'`)).rows[0].q;assert.equal(+server,22.75);
  assert.deepEqual(C.errors||[],[]);console.log('fabric hold r165 OK');process.exit(0);
})().catch(e=>{console.error(e);process.exit(1);});
