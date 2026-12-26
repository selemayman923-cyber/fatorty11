// فحص r131 (المرحلة 1): يوم كامل لتاجر قماش بـ 3 أدوار على نسخة PGlite.
// مش اختبار في السلسلة: بيطبع كل اللي لقاه (FINDING) وفي الآخر المطابقة بالقرش بين الأجهزة والكشف والخادم.
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const plain=v=>JSON.parse(JSON.stringify(v));const r2=v=>Math.round(v*100)/100+0;const tick=(ms=20)=>new Promise(r=>setTimeout(r,ms));
const findings=[];const find=(area,what,detail)=>{findings.push({area,what,detail});console.log('FINDING',area,'—',what,detail?JSON.stringify(detail):'');};
const step=(name,fn)=>fn().then(v=>{console.log('ok',name,v===undefined?'':JSON.stringify(v));return v;},e=>{find(name,'خطأ أثناء الخطوة',String(e&&e.stack||e).split('\n').slice(0,3).join(' | '));});
(async()=>{const pg=await createAccountingDatabase();const apps=[];try{
  for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  await pg.exec(await fs.readFile('tools/fixtures/stock-reservations.sql.reference','utf8'));
  for(const f of ['sns-r75-stock-integrity.sql','sns-r76-supplier-finance.sql','sns-r117-cairo-date.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  const day=(await pg.query('select current_date::text d')).rows[0].d;
  const A=createShopApp(pg,ids.owner,'manager');apps.push(A);A.day(day);A.online(true);
  A.call(()=>{snsSetActivity('upholstery');db.branches=[{id:'main',name:'الرئيسي'},{id:'home',name:'مخزن البيت'}];db.settings.activeBranch='main';
    db.products=[
      {id:'qt',name:'قطيفة',unit:'متر',cat:'أقمشة',qty:100,bq:{main:70,home:30},cost:80,price:140,upholstery:{kind:'fabric',family:'قطيفة',color:'بيج',roll:'R-1',lot:'L1',widthCm:140}},
      {id:'fm',name:'فوم أصفر',unit:'لوح',qty:50,bq:{main:40,home:10},cost:130,price:150},
      {id:'gl',name:'غرا',unit:'كيلو',qty:60,bq:{main:40,home:20},cost:45,price:70}];
    db.customers=[{id:'w1',name:'ورشة الأمل',phone:'01100000001',balance:0},{id:'w2',name:'ورشة النور',phone:'01100000002',balance:0}];
    db.suppliers=[{id:'s1',name:'مصنع المحلة',phone:'01200000001',balance:0}];
    db.banks=[{id:'b1',name:'بنك مصر',balance:0}];
    db.cash=[{id:'open',type:'in',amount:10000,note:'رصيد أول',date:today(),acct:'cash'}];
    _rebuildCustIdx();_rebuildProdIdx();window.confirmBox=async()=>true;window.fatAskAccount=async()=>'cash';window.promptBox=async()=>'';window.printThermal=()=>{};});
  await A.sync();
  const settle=async(app=A)=>{await app.evalJs('snsWaitForSync(CURRENT_ORG)');await app.sync();};
  const outbox=app=>plain(app.call(()=>snsReadOutbox?snsReadOutbox():null));
  const sell=async(app,cust,lines,pay,extra={})=>{const res=app.call(([cust,lines,pay,extra])=>{go('pos');cart=[];
      for(const [pid,q] of lines){posTap(pid);if(document.getElementById('up_pick_amount')){const i=document.getElementById('up_pick_amount');i.value=String(q);i.dispatchEvent(new Event('input',{bubbles:true}));document.getElementById('up_pick_add').click();}else if(document.getElementById('pickQty')&&document.getElementById('modalBg')?.classList.contains('open')){const i=document.getElementById('pickQty');i.value=String(q);i.dispatchEvent(new Event('input',{bubbles:true}));pickerConfirm();}else cart.at(-1).qty=q;}
      renderCart();const s=document.getElementById('posCustomer');s.value=cust;s.dispatchEvent(new Event('change',{bubbles:true}));
      const p=document.getElementById('posPay');p.value=pay;p.dispatchEvent(new Event('change',{bubbles:true}));
      if(pay==='split'){const c=document.getElementById('posSplitCash');c.value=String(extra.cash);c.dispatchEvent(new Event('input',{bubbles:true}));posSplitChanged('cash');const a=document.getElementById('posSplitAcct');if(a)a.value=extra.acct||'b1';}
      const n=db.sales.length;posCheckout();try{closeModal();}catch(_){}
      return db.sales.length>n?{id:db.sales.at(-1).id,no:db.sales.at(-1).no,total:db.sales.at(-1).total,paid:db.sales.at(-1).paidAmount,due:db.sales.at(-1).dueAmount}:{refused:document.getElementById('toast')?.textContent||''};},[cust,lines,pay,extra]);
    await tick(60);await settle(app);return res;};
  const ret=async(app,saleId,lineIdx,q,opts={})=>{const r=app.call(([id,i,q,o])=>{returnForm('sale',id,o.warehouse);retLines[i].ret=q;calcRet();
      const rr=document.getElementById('retReason');if(rr){if(![...rr.options].some(x=>x.value==='عيب'))rr.add(new Option('عيب','عيب'));rr.value='عيب';}
      if(o.credit){const box=document.querySelector('[data-return-credit] input[value=credit]');if(box){box.checked=true;box.dispatchEvent(new Event('change',{bubbles:true}));}}
      if(o.warehouse){const s=document.getElementById('snsSaleReturnWarehouse');if(s){s.value=o.warehouse;s.dispatchEvent(new Event('change',{bubbles:true}));}}
      return db.returns.length;},[saleId,lineIdx,q,opts]);
    await app.evalJs('saveReturn()');try{app.call(()=>closeModal());}catch(_){}await settle(app);
    const after=app.call(()=>db.returns.length);return after>r?plain(app.call(()=>{const x=db.returns.at(-1);return {no:x.no,total:x.total,wh:x.stockReturnWarehouse||x.branch,credit:x.keptAsCredit||0};})):{refused:app.call(()=>document.getElementById('toast')?.textContent||'')};};

  // ===== صباحاً: المالك =====
  const s1=await step('بيع كاش فوم لورشة الأمل',()=>sell(A,'w1',[['fm',2]],'cash'));
  const s2=await step('بيع آجل فوم لورشة النور',()=>sell(A,'w2',[['fm',3]],'credit'));
  const s3=await step('بيع مقسوم (كاش + بنك)',()=>sell(A,'w1',[['fm',2]],'split',{cash:100,acct:'b1'}));
  const s4=await step('بيع قماش بالمتر 2.5',()=>sell(A,'w1',[['qt',2.5]],'cash'));
  const s5=await step('بيع غرا بالكيلو 1.5',()=>sell(A,'w2',[['gl',1.5]],'cash'));
  // حجز بعربون وتسليم على دفعتين
  const hold=await step('حجز 4 لوح بعربون 300',async()=>{A.call(()=>{go('pos');cart=[];posTap('fm');cart.at(-1).qty=4;renderCart();const s=document.getElementById('posCustomer');s.value='w1';s.dispatchEvent(new Event('change',{bubbles:true}));snsOpenStockHold();
      const f=document.querySelector('#modal form');f.elements.advance.value='300';});
    await A.evalJs("snsSaveStockHold(document.querySelector('#modal form'))");await settle();
    return plain(A.call(()=>{const h=db.heldSales.at(-1);return h?{id:h.id,status:h.status,deposit:h.deposit?.amount}:{toast:document.getElementById('toast')?.textContent,modal:document.getElementById('modal')?.textContent.slice(0,200),cart:cart.length};}));});
  for(const [n,q] of [[1,2],[2,2]])await step('تسليم دفعة '+n+' من الحجز',async()=>{
    const hid=hold?.id;if(!hid)throw Error('no hold');
    A.call(([hid,q])=>{go('pos');cart=[];snsStockHoldShipmentForm(hid);const i=document.querySelector('#modal [data-line]');if(i.type==='checkbox')i.checked=true;else i.value=String(q);snsResumeStockHold(hid,document.querySelector('#modal form'));
      const s=document.getElementById('posCustomer');if(s&&!s.value){s.value='w1';s.dispatchEvent(new Event('change',{bubbles:true}));}
      const p=document.getElementById('posPay');p.value='cash';p.dispatchEvent(new Event('change',{bubbles:true}));window.__n=db.sales.length;posCheckout();try{closeModal();}catch(_){}},[hid,q]);
    await tick(60);await settle();
    return plain(A.call(hid=>{const h=db.heldSales.find(x=>x.id===hid);const s=db.sales.at(-1);return {made:db.sales.length-window.__n,status:h.status,remaining:h.remaining,applied:h.depositApplied,saleTotal:s.total,salePaid:s.paidAmount,adv:s.stockHoldAdvance};},hid));});
  // مرتجعات
  if(s1?.id)await step('مرتجع كاش لوح من فاتورة 1',()=>ret(A,s1.id,0,1));
  if(s4?.id)await step('مرتجع كرصيد متر من القماش',()=>ret(A,s4.id,0,1,{credit:true}));
  if(s3?.id)await step('مرتجع على مخزن البيت',()=>ret(A,s3.id,0,1,{warehouse:'home'}));
  // تحويل بين المخازن
  await step('تحويل 5 متر قطيفة من البيت للرئيسي',async()=>{A.call(()=>{db.settings.activeBranch='home';fatTransferModal('qt');_tfRows=[{pid:'qt',qty:5}];fatTfRender();fatTfConfirm();fatTfConfirm();db.settings.activeBranch='main';});await settle();
    return plain(A.call(()=>findProduct('qt').bq));});
  // شراء باستلام موزّع وسداد للمورد
  await step('شراء 10 لوح آجل، 6 للرئيسي و4 للبيت',async()=>{A.call(()=>{invoiceForm('purchase',null,'s1');invLines=[{pid:'fm',qty:10,price:120,receiptAllocation:{pid:'fm',quantities:{main:'6',home:'4'}}}];renderInvLines();calcInv();
      const pm=document.getElementById('inv_pm');pm.value='credit';pm.dispatchEvent(new Event('change',{bubbles:true}));});
    await A.evalJs('saveInvoice()');try{A.call(()=>closeModal());}catch(_){}await settle();
    return plain(A.call(()=>({bq:findProduct('fm').bq,supplier:findSupplier('s1').balance})));});
  await step('سداد 500 للمورد',async()=>{await A.evalJs("snsSettleParty('purchase','s1',{preset:{amount:500,account:'cash'}})");try{A.call(()=>closeModal());}catch(_){}await settle();return A.call(()=>findSupplier('s1').balance);});
  // عرض سعر يتحول
  await step('عرض سعر يتحول لفاتورة',async()=>{const id=A.call(()=>{go('pos');cart=[];posTap('fm');cart.at(-1).qty=1;renderCart();const c=document.getElementById('posCustomer');c.value='w2';c.dispatchEvent(new Event('change',{bubbles:true}));posSaveAsQuote();const t=document.getElementById('toast')?.textContent;cart=[];renderCart();return db.quotes.at(-1)?.id||('NOQUOTE '+t);});console.log('quote id',id);
    A.call(id=>convertQuote(id),id);await tick();const q=A.call(id=>db.quotes.find(x=>x.id===id),id);
    if(q.status!=='open')find('عرض السعر','التحويل غيّر الحالة قبل الحفظ',{status:q.status});
    const isPos=A.call(()=>current==='pos'&&cart.some(l=>l.quoteId));
    if(isPos){A.call(()=>{const p=document.getElementById('posPay');p.value='credit';p.dispatchEvent(new Event('change',{bubbles:true}));posCheckout();});}else A.call(()=>{const pm=document.getElementById('inv_pm');if(pm){pm.value='credit';pm.dispatchEvent(new Event('change',{bubbles:true}));}saveInvoice();});
    await tick(60);try{A.call(()=>closeModal());}catch(_){}await settle();
    return plain(A.call(id=>({status:db.quotes.find(x=>x.id===id)?.status,sale:db.sales.at(-1).total}),id));});
  // تحصيل
  await step('تحصيل 200 من ورشة النور',async()=>{await A.evalJs("snsSettleParty('sale','w2',{preset:{amount:200,account:'cash'}})");try{A.call(()=>closeModal());}catch(_){}await settle();return A.call(()=>findCustomer('w2').balance);});

  // ===== الضهر: المحاسب والكاشير =====
  const C=createShopApp(pg,ids.accountant,'accountant');apps.push(C);C.day(day);C.online(true);await C.evalJs('pullV2()');
  C.call(()=>{window.confirmBox=async()=>true;window.fatAskAccount=async()=>'cash';window.promptBox=async()=>'';window.printThermal=()=>{};});
  const K=createShopApp(pg,ids.cashier,'cashier');apps.push(K);K.day(day);K.online(true);await K.evalJs('pullV2()');
  K.call(()=>{window.confirmBox=async()=>true;window.fatAskAccount=async()=>'cash';window.promptBox=async()=>'';window.printThermal=()=>{};});
  await step('المحاسب: بيع آجل لورشة الأمل',()=>sell(C,'w1',[['gl',2]],'credit'));
  await step('المحاسب: تحصيل 100 من ورشة الأمل',async()=>{await C.evalJs("snsSettleParty('sale','w1',{preset:{amount:100,account:'cash'}})");try{C.call(()=>closeModal());}catch(_){}await settle(C);return C.call(()=>findCustomer('w1').balance);});
  const k1=await step('الكاشير: بيع كاش قماش 1.75 متر',()=>sell(K,'',[['qt',1.75]],'cash'));
  await step('الكاشير: يحاول آجل',()=>sell(K,'w2',[['fm',1]],'credit'));
  await step('الكاشير: يحاول مرتجع',async()=>k1?.id?ret(K,k1.id,0,0.5):'skip');
  for(const app of [K,C,A])await app.evalJs('pullV2()');

  // ===== المطابقة =====
  const server=async(kind)=>Object.fromEntries((await pg.query("select local_id,data from public.v2_records where org_id=$1 and kind=$2",[ids.mainShop,kind])).rows.map(r=>[r.local_id,r.data]));
  const sp=await server('products'),sc=await server('customers'),ss=await server('suppliers'),scash=await server('cash');
  const snap=app=>plain(app.call(()=>({
    cash:r2(cashBalance()),bank:r2(bankBalance('b1')),
    products:Object.fromEntries(db.products.map(p=>[p.id,{qty:r2(p.qty),bq:Object.fromEntries(Object.entries(p.bq||{}).map(([k,v])=>[k,r2(v)]))}])),
    customers:Object.fromEntries(db.customers.map(c=>[c.id,{bal:r2(c.balance),stmt:r2(snsPartyLedgerBalance('customer',c))}])),
    suppliers:Object.fromEntries(db.suppliers.map(c=>[c.id,{bal:r2(c.balance),stmt:r2(snsPartyLedgerBalance('supplier',c))}])),
    balanced:fatTrialBalance('','').balanced,outbox:(snsReadOutbox?.()||[]).length,z:snsZPartyMoney(today())})));
  const sA=snap(A),sC=snap(C),sK=snap(K);
  console.log('OWNER',JSON.stringify(sA));
  const serverCash=r2(Object.values(scash).filter(m=>(m.acct||'cash')==='cash'&&!m.deleted).reduce((s,m)=>s+(m.type==='in'?1:-1)*(+m.amount||0),0));
  if(serverCash!==sA.cash)find('الخزنة','الخادم مختلف عن جهاز المالك',{server:serverCash,owner:sA.cash});
  for(const [name,s] of [['المحاسب',sC],['الكاشير',sK]]){
    if(s.cash!==sA.cash&&name!=='الكاشير')find('الخزنة',name+' شايف رقم تاني',{owner:sA.cash,[name]:s.cash});
    for(const id of Object.keys(sA.products))if(JSON.stringify(s.products[id])!==JSON.stringify(sA.products[id]))find('المخزون',name+' شايف رصيد تاني',{id,owner:sA.products[id],[name]:s.products[id]});
    for(const id of Object.keys(sA.customers))if(s.customers[id]&&s.customers[id].bal!==sA.customers[id].bal)find('العملاء',name+' شايف رصيد تاني',{id,owner:sA.customers[id],[name]:s.customers[id]});}
  for(const [id,p] of Object.entries(sA.products)){
    const sum=r2(Object.values(p.bq).reduce((a,b)=>a+b,0));if(sum!==p.qty)find('المخزون','مجموع المخازن مش مساوي الرصيد',{id,...p});
    if(p.qty<0||Object.values(p.bq).some(v=>v<0))find('المخزون','رصيد بالسالب',{id,...p});
    const srv=sp[id];if(r2(+srv.qty)!==p.qty||Object.entries(p.bq).some(([k,v])=>r2(+(srv.bq||{})[k]||0)!==v))find('المخزون','الخادم مختلف',{id,device:p,server:{qty:srv.qty,bq:srv.bq}});}
  for(const [id,c] of Object.entries(sA.customers)){if(c.bal!==c.stmt)find('العملاء','الرصيد مش مطابق للكشف',{id,...c});if(r2(+sc[id].balance)!==c.bal)find('العملاء','الخادم مختلف',{id,device:c.bal,server:sc[id].balance});}
  for(const [id,c] of Object.entries(sA.suppliers)){if(c.bal!==c.stmt)find('الموردين','الرصيد مش مطابق للكشف',{id,...c});if(r2(+ss[id].balance)!==c.bal)find('الموردين','الخادم مختلف',{id,device:c.bal,server:ss[id].balance});}
  if(!sA.balanced)find('القيود','ميزان المراجعة مش متوازن');
  for(const [n,s] of [['المالك',sA],['المحاسب',sC],['الكاشير',sK]])if(s.outbox)find('المزامنة',n+' عنده حاجات مااتبعتتش',{outbox:s.outbox});
  // تقفيل اليوم بيفتح من غير أخطاء
  const zText=A.call(()=>{go('zreport');return document.getElementById('content').textContent.replace(/\s+/g,' ').slice(0,400);});console.log('Z',zText);
  console.log('SALES',JSON.stringify(plain(A.call(()=>db.sales.map(x=>[x.no,x.customerName,x.total,x.paidAmount,x.dueAmount,x.payMethod,x.items.map(i=>i.name+'×'+i.qty).join('+'),x.user||''])))));
  for(const app of [A,C,K]){const e=typeof app.errors==='function'?app.errors():app.errors;if(e&&e.length)find('أخطاء الصفحة','',e.slice(0,5));}
  console.log('\nFINDINGS',JSON.stringify(findings,null,1));
}finally{for(const a of apps)try{a.close();}catch(_){} await pg.close();}process.exit(0);})().catch(e=>{console.error(e);process.exit(1);});
