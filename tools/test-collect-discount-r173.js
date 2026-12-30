// r173 (طلب محل الأقمشة): ١) «خصم» وقت التحصيل: العميل فاصل → المالك يكتب المدفوع والخصم مرة واحدة.
// الخزينة بتاخد المدفوع بس، الخصم بيتسجل «خصم مسموح به للعملاء» على الخادم، الفاتورة بتتقفل، والإيصال بيبيّن الخصم.
// ٢) «حوّل لصنف بالقطعة»: إسفنج اتسجل بالمتر المكعب بالغلط ومفيش عليه بيع (ريبوند 17 سم).
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const plain=v=>v===undefined?v:JSON.parse(JSON.stringify(v));const tick=(ms=40)=>new Promise(r=>setTimeout(r,ms));
(async()=>{const pg=await createAccountingDatabase();
  for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  await pg.exec(await fs.readFile('tools/fixtures/stock-reservations.sql.reference','utf8'));
  for(const f of ['sns-r75-stock-integrity.sql','sns-r76-supplier-finance.sql','sns-r117-cairo-date.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  const day=(await pg.query('select current_date::text d')).rows[0].d;
  const A=createShopApp(pg,ids.owner,'manager');A.day(day);A.online(true);
  A.call(()=>{snsSetActivity('upholstery');db.branches=[{id:'main',name:'الفرع الرئيسي'}];db.settings.activeBranch='main';
    db.products=[{id:'fm',name:'فوم أصفر',unit:'لوح',qty:500,bq:{main:500},cost:130,price:250},
      {id:'rb',name:'فوم ريبوند 17 سم | 120×200 سم | كثافة 70',cat:'إسفنج',unit:'م³',qty:2,bq:{main:2},cost:2307.24,price:0,upholstery:{kind:'foam',density:70,kgPrice:0,kgWholesale:0}},
      {id:'rs',name:'فوم ريبوند 9 سم بلوك',cat:'إسفنج',unit:'م³',qty:3,bq:{main:3},cost:1000,price:1500,upholstery:{kind:'foam',density:70,kgPrice:0,kgWholesale:0}}];
    db.customers=[{id:'w',name:'ورشة الأمل',phone:'01100000001',balance:0}];
    db.cash=[{id:'open',type:'in',amount:5000,desc:'رصيد أول',date:today(),acct:'cash'}];
    _rebuildCustIdx();_rebuildProdIdx();window.confirmBox=async()=>true;window.fatAskAccount=async()=>'cash';window.printThermal=()=>{};});
  await A.sync();const settle=async()=>{await A.evalJs('snsWaitForSync(CURRENT_ORG)');await A.sync();};
  // فاتورة آجل 1000 (4 ألواح × 250)
  const sid=A.call(()=>{go('pos');cart=[{lid:uid(),pid:'fm',qty:4}];renderCart();const s=document.getElementById('posCustomer');s.value='w';s.dispatchEvent(new Event('change',{bubbles:true}));
    const p=document.getElementById('posPay');p.value='credit';p.dispatchEvent(new Event('change',{bubbles:true}));const n=db.sales.length;posCheckout();try{closeModal();}catch(_){}return db.sales.length>n?db.sales.at(-1).id:null;});
  assert.ok(sid);await settle();assert.equal(A.call(()=>findCustomer('w').balance),1000);
  const cash0=A.call(()=>cashBalance());
  // 1) خصم أكبر من الرصيد: مرفوض ومفيش حاجة اتسجلت
  A.call(()=>{window.promptBox=async(m,o)=>{window._snsDlgExtra=o?.extra?'300':null;return '800';};});
  await A.evalJs(`snsSettleParty('sale','w')`);
  assert.match(A.call(()=>document.getElementById('toast').textContent),/أكبر من اللي عليه/);assert.equal(A.call(()=>findCustomer('w').balance),1000);assert.equal(A.call(()=>cashBalance()),cash0);
  // 2) العميل دفع 750 والمالك خصم 250
  A.call(()=>{window._offered=null;window.promptBox=async(m,o)=>{window._offered=o?.extra?.label||'';window._snsDlgExtra=o?.extra?'٢٥٠':null;return '750';};});
  await A.evalJs(`snsSettleParty('sale','w')`);await settle();
  const st=plain(A.call(([sid,cash0])=>{const w=findCustomer('w'),s=db.sales.find(x=>x.id===sid);const rec=db.cash.filter(r=>r.receiptNo).at(-1);
    const stmt=snsPartyStatementRows('customer',w).reduce((t,r)=>t+(+r.debit||0)-(+r.credit||0),0);
    return {offered:window._offered,bal:w.balance,stmt:Math.round(stmt*100)/100,cashIn:Math.round((cashBalance()-cash0)*100)/100,due:s.dueAmount,
      disc:rec?.receiptDiscount,after:rec?.receiptBalanceAfter,receipt:snsCollectionReceiptHtml(rec.receiptNo).replace(/<[^>]+>/g,' ').replace(/\s+/g,' '),bal2:fatTrialBalance('','').balanced};},[sid,cash0]));
  assert.match(st.offered,/خصم/);assert.equal(st.bal,0);assert.equal(st.stmt,0,'statement = balance');assert.equal(st.cashIn,750,'only the paid amount enters the drawer');
  assert.equal(st.due,0,'invoice closed');assert.equal(st.disc,250);assert.equal(st.after,0);assert.match(st.receipt,/خصم 250/);assert.ok(st.bal2,'books balanced');
  // الخصم على حساب «خصم مسموح به للعملاء»
  const srv=(await pg.query("select data from public.v2_records where org_id=$1 and kind='customers' and local_id='w'",[ids.mainShop])).rows[0]?.data;
  assert.equal(+srv.balance,0,'server balance');
  const jr=plain(A.call(()=>{const lab=snsAccountLabel('5295');return {lab,lines:fatBuildJournal('','').filter(j=>/تسوية رصيد/.test(j.desc)).flatMap(j=>j.lines.map(l=>[l.acct,(+l.debit||0)+0,(+l.credit||0)+0]))};}));
  assert.equal(jr.lab,'خصم مسموح به للعملاء');assert.ok(jr.lines.some(l=>l[0]===jr.lab&&l[1]===250),'posted to 5295: '+JSON.stringify(jr.lines));
  // 3) كاشير: مفيش خانة خصم
  const C=createShopApp(pg,ids.cashier,'cashier');C.day(day);C.online(true);await C.evalJs('pullV2()');
  A.call(()=>{findCustomer('w');});
  C.call(()=>{const w=findCustomer('w');w.balance=100;window.fatAskAccount=async()=>'cash';window._offered='x';window.promptBox=async(m,o)=>{window._offered=o?.extra?'yes':'no';return null;};});
  await C.evalJs(`snsSettleParty('sale','w')`);assert.equal(C.call(()=>window._offered),'no','cashier gets no discount field');
  // 4) التحصيل العادي من غير خصم زي ما هو
  // 5) ريبوند 17: «حوّل لصنف بالقطعة»
  A.call(()=>{go('products');productForm('rb');});await tick(30);
  assert.ok(A.call(()=>!!document.getElementById('snsFoamToPiece')),'convert button on a foam item with no sales');
  A.call(()=>{window.promptBox=async()=>'2600';});await A.evalJs(`snsFoamToPiece('rb')`);
  const rb=plain(A.call(()=>{const p=findProduct('rb');return {unit:p.unit,kind:upholsteryKind(p),qty:p.qty,bq:p.bq.main,cost:p.cost,price:p.price,bal:fatTrialBalance('','').balanced};}));
  assert.deepEqual(rb,{unit:'قطعة',kind:'',qty:2,bq:2,cost:2307.24,price:2600,bal:true});
  // بيع قطعة بعد التحويل: بتنقص 1
  A.call(()=>{go('pos');cart=[{lid:uid(),pid:'rb',qty:1}];renderCart();const s=document.getElementById('posCustomer');s.value='';s.dispatchEvent(new Event('change',{bubbles:true}));const p=document.getElementById('posPay');p.value='cash';p.dispatchEvent(new Event('change',{bubbles:true}));posCheckout();try{closeModal();}catch(_){}});
  assert.equal(A.call(()=>findProduct('rb').qty),1);
  // صنف عليه بيع: الزرار مش بيظهر
  A.call(()=>{db.sales.push({id:'old1',no:999,date:today(),items:[{pid:'rs',qty:0.1,price:1500}],total:150});go('products');productForm('rs');});await tick(30);
  assert.equal(A.call(()=>!!document.getElementById('snsFoamToPiece')),false);assert.match(A.call(()=>snsFoamToPieceBlock(findProduct('rs'))),/عليه بيع/);
  A.call(()=>{db.sales=db.sales.filter(s=>s.id!=='old1');try{closeModal();}catch(_){}});
  await settle();
  const srvRb=(await pg.query("select data from public.v2_records where org_id=$1 and kind='products' and local_id='rb'",[ids.mainShop])).rows[0]?.data;
  assert.equal(srvRb.unit,'قطعة');assert.equal(srvRb.upholstery??null,null);
  // 6) «كانت تصحيح غلط» على تسوية فيها سطرين لنفس الحساب (رافت لبن): بينقل المجموع كله
  const rc=plain(A.call(()=>snsPBReclassLines({id:'pb1',changes:[{id:'s9',lines:[{code:'2100',debit:0,credit:50000},{code:'5296',debit:50000,credit:0},{code:'2100',debit:0,credit:50000},{code:'5296',debit:50000,credit:0}]}]})));
  assert.deepEqual(rc.map(l=>[l.debit,l.credit]),[[0,100000],[100000,0]],'reclass moves the whole 100,000');
  assert.deepEqual(A.errors||[],[]);
  console.log('PASS r173: reclass sums repeated lines; discount at collection (drawer gets the paid amount, discount on 5295, invoice closed, shown on receipt; cashier has no field); foam block with no sales converts to a piece item');
  process.exit(0);
})().catch(e=>{console.error(e);process.exit(1);});
