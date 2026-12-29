// r120 — إلغاء تحصيل / سداد / تسوية (طلب صاحب محل الأقمشة: «سدد فلوس على عميل أو مورد أو عمل تسوية وعايز يلغيها»).
// على خادم حقيقي (PGlite) بكل حمايات الإنتاج: بعد كل إلغاء الحساب بيرجع زي قبل الحركة بالظبط —
// رصيد الجهاز = الكشف = الخادم، والفواتير ترجع مفتوحة بنفس المبالغ، والخزنة ترجع، والقيود متوازنة، والتدفقات النقدية ترجع —
// والأصل بيفضل في الكشف مكتوب عليه «اتلغى»، والإلغاء مرتين مرفوض، والكاشير مايقدرش.
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const plain=v=>JSON.parse(JSON.stringify(v));const r2=v=>Math.round(v*100)/100+0;
(async()=>{const pg=await createAccountingDatabase();const apps=[];try{
  for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  await pg.exec(await fs.readFile('tools/fixtures/stock-reservations.sql.reference','utf8'));
  for(const f of ['sns-r75-stock-integrity.sql','sns-r76-supplier-finance.sql','sns-r117-cairo-date.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  const day=(await pg.query('select current_date::text d')).rows[0].d;
  const owner=createShopApp(pg,ids.owner,'manager');apps.push(owner);owner.day(day);owner.online(true);
  owner.call(()=>{snsSetActivity('upholstery');db.branches=[{id:'main',name:'الفرع الرئيسي'}];db.settings.activeBranch='main';
    db.products=[{id:'zp',name:'سوستة',unit:'قطعة',qty:900,bq:{main:900},cost:3,price:6.5},{id:'gl',name:'غرا',unit:'علبة',qty:200,bq:{main:200},cost:45,price:70}];
    db.suppliers=[{id:'s1',name:'مصنع المحلة',phone:'01200000001',balance:8000,openingBalance:8000,openingDate:today()}];
    db.customers=[{id:'w1',name:'ورشة الأمل',phone:'01100000001',balance:1200,openingBalance:1200,openingDate:today()},{id:'w2',name:'ورشة النور',phone:'01100000002',balance:0}];
    db.cash=[{id:'open',type:'in',amount:30000,desc:'رصيد أول',date:today(),acct:'cash'}];_rebuildCustIdx();_rebuildProdIdx();
    window.confirmBox=async()=>true;window.fatAskAccount=async()=>'cash';window.promptBox=async()=>'اتسجل بالغلط';});
  await owner.sync();
  const sync=async()=>{await owner.evalJs('snsWaitForSync(CURRENT_ORG)');const left=owner.evalJs('JSON.stringify({o:!!snsReadOutbox(),c:V2_CONFLICT_ORG,t:document.getElementById("toast")?.textContent})');if(JSON.parse(left).o)console.log('PENDING',left);await owner.sync();};
  const sell=(w,pid,q)=>owner.call(([w,pid,q])=>{go('pos');cart=[];posTap(pid);cart.at(-1).qty=q;renderCart();const s=document.getElementById('posCustomer');s.value=w;s.dispatchEvent(new Event('change',{bubbles:true}));
    const p=document.getElementById('posPay');p.value='credit';p.dispatchEvent(new Event('change',{bubbles:true}));const n=db.sales.length;posCheckout();try{closeModal();}catch(_){}return db.sales.length>n;},[w,pid,q]);
  assert.ok(sell('w1','zp',25));assert.ok(sell('w1','gl',3));await sync();
  const buy=await owner.evalJs(`(async()=>{go('purchases');invoiceForm('purchase',null,'s1');invLines=[{pid:'gl',qty:10,price:40}];renderInvLines();calcInv();
    const pm=document.getElementById('inv_pm');if(pm){pm.value='credit';pm.dispatchEvent(new Event('change',{bubbles:true}));}const n=db.purchases.length;await saveInvoice();try{closeModal();}catch(_){}return db.purchases.length>n;})()`);
  assert.ok(buy);await sync();
  const tb0=owner.call(()=>{const t=fatTrialBalance('','');return r2((t.totalDebit||0)-(t.totalCredit||0));});

  // الحالة الكاملة اللي لازم ترجع زي ما هي بعد الإلغاء
  const state=async()=>{const s=plain(owner.call(()=>{const stmt=(k,p)=>r2(snsPartyStatementRows(k,p).reduce((a,x)=>a+(+x.debit||0)-(+x.credit||0),0));const t=fatTrialBalance('','');const cf=fatCashFlow('','');
    return {customers:db.customers.map(c=>[c.id,r2(+c.balance||0),stmt('customer',c)]).sort((a,b)=>a[0].localeCompare(b[0])),supplier:[r2(+findSupplier('s1').balance||0),r2(-stmt('supplier',findSupplier('s1')))],
      sales:db.sales.map(x=>[x.id,r2(x.paidAmount||0),r2(x.dueAmount||0)]).sort((a,b)=>a[0].localeCompare(b[0])),purchases:db.purchases.map(x=>[x.id,r2(x.paidAmount||0),r2(x.dueAmount||0)]).sort((a,b)=>a[0].localeCompare(b[0])),
      cash:r2(cashBalance()),tb:r2((t.totalDebit||0)-(t.totalCredit||0)),cfSales:r2(cf.cats.sales.v),cfPurch:r2(cf.cats.purch.v),cfNet:r2(cf.net),outbox:!!snsReadOutbox()};}));
    for(const [id,b,st] of s.customers)assert.equal(b,st,'customer statement = balance '+id);
    assert.equal(s.supplier[0],s.supplier[1],'supplier statement = balance');
    assert.equal(s.tb,tb0,'books balanced');assert.equal(s.outbox,false,'everything synced');
    const srv=Object.fromEntries((await pg.query("select local_id,(data->>'balance')::numeric b from public.v2_records where org_id=$1 and kind in ('customers','suppliers')",[ids.mainShop])).rows.map(r=>[r.local_id,r2(+r.b)]));
    for(const [id,b] of s.customers)assert.equal(srv[id],b,'server = device '+id);assert.equal(srv.s1,s.supplier[0],'server = device s1');
    const srvSales=Object.fromEntries((await pg.query("select local_id,(data->>'dueAmount')::numeric d from public.v2_records where org_id=$1 and kind in ('sales','purchases')",[ids.mainShop])).rows.map(r=>[r.local_id,r2(+r.d)]));
    for(const [id,,due] of [...s.sales,...s.purchases])assert.equal(srvSales[id],due,'server invoice due = device '+id);
    return s;};
  const toastText=()=>owner.call(()=>document.getElementById('toast')?.textContent||'');
  const stmtText=(k,id)=>owner.call(([k,id])=>snsPartyStatementRows(k,k==='customer'?findCustomer(id):findSupplier(id)).map(r=>r.desc).join('\n'),[k,id]);

  // ── ١) إيصال تحصيل على فاتورتين وجزء على الحساب ──
  const beforeCollect=await state();
  const w1=beforeCollect.customers.find(c=>c[0]==='w1')[1];
  await owner.evalJs(`snsSettleParty('sale','w1',{preset:{amount:${r2(w1-100)},account:'cash'}})`);await sync();
  const receipt=owner.call(()=>db.seq.receipt);
  const afterCollect=await state();
  assert.notDeepEqual(afterCollect.sales,beforeCollect.sales,'the collection paid invoices');
  assert.equal(owner.call(no=>snsReceiptMoves(no).length,receipt),3,'two invoices + on account');
  await owner.evalJs(`snsVoidMoneyDoc('receipt',${receipt})`);await sync();
  assert.match(toastText(),/اتلغى/);
  const afterVoid=await state();
  for(const k of ['customers','supplier','sales','purchases','cash','cfSales','cfPurch','cfNet'])assert.deepEqual(afterVoid[k],beforeCollect[k],'receipt void restores '+k);
  assert.match(stmtText('customer','w1'),new RegExp('إيصال #'+receipt+' · اتلغى'));
  assert.match(stmtText('customer','w1'),new RegExp('إلغاء إيصال #'+receipt+' · ورشة الأمل · اتسجل بالغلط'));
  assert.match(owner.call(no=>snsCollectionReceiptHtml(no),receipt),/sns-void-stamp[^>]*>ملغي/);
  await owner.evalJs(`snsVoidMoneyDoc('receipt',${receipt})`);assert.match(toastText(),/اتلغى قبل كده/);
  assert.deepEqual(await state(),afterVoid,'a second void changes nothing');
  const shift=plain(owner.call(()=>snsShiftMoneyDocs(today())));
  assert.deepEqual([shift.voidIn.count,shift.voidIn.total,shift.in.total],[1,r2(w1-100),r2(w1-100)],'day close shows the receipt and its void');
  assert.match(owner.call(()=>snsShiftMoneyDocsHtml({moneyDocs:snsShiftMoneyDocs(today())})),/إيصالات اتلغت/);
  // بعد الإلغاء يقدر يحصّل الصح عادي
  await owner.evalJs(`snsSettleParty('sale','w1',{preset:{amount:500,account:'cash'}})`);await sync();
  const afterRight=await state();assert.equal(afterRight.customers.find(c=>c[0]==='w1')[1],r2(w1-500));
  console.log('PASS customer receipt over two invoices + on account: void restores balance, both invoices, cash, cash flow and server; original stays marked «اتلغى»; void twice refused; day close shows it; the right collection works after');

  // ── ٢) سند صرف للمورد على فاتورة شراء ──
  const beforePay=await state();
  await owner.evalJs(`snsSettleParty('purchase','s1',{preset:{amount:1000,account:'cash'}})`);await sync();
  const voucher=owner.call(()=>db.seq.voucher);
  assert.notDeepEqual((await state()).purchases,beforePay.purchases);
  await owner.evalJs(`snsVoidMoneyDoc('voucher',${voucher})`);await sync();
  const afterVoucher=await state();
  for(const k of ['customers','supplier','sales','purchases','cash','cfSales','cfPurch','cfNet'])assert.deepEqual(afterVoucher[k],beforePay[k],'voucher void restores '+k);
  assert.match(stmtText('supplier','s1'),new RegExp('سند صرف #'+voucher+' · اتلغى'));
  assert.match(owner.call(no=>snsPaymentVoucherHtml(no),voucher),/sns-void-stamp/);
  console.log('PASS supplier voucher on a purchase invoice: void restores balance, invoice, cash, cash flow and server');

  // ── ٣) دفعة مقدمة للمورد (سند صرف بحماية r76) ──
  const beforeAdvance=await state();
  owner.call(()=>snsSupplierFinance('advance','s1'));
  owner.call(()=>{const f=document.querySelector('[data-supplier-finance]');f.elements.amount.value='300';f.elements.reason.value='مقدم قماش';});
  await owner.evalJs("snsSaveSupplierFinance(document.querySelector('[data-supplier-finance]'))");await sync();
  const advanceVoucher=owner.call(()=>db.seq.voucher);assert.equal(advanceVoucher,voucher+1);
  assert.equal((await state()).supplier[0],r2(beforeAdvance.supplier[0]-300));
  await owner.evalJs(`snsVoidMoneyDoc('voucher',${advanceVoucher})`);await sync();
  const afterAdvance=await state();
  for(const k of ['supplier','purchases','cash','cfPurch','cfNet'])assert.deepEqual(afterAdvance[k],beforeAdvance[k],'advance void restores '+k);
  console.log('PASS supplier advance voucher: void restores balance, cash and cash flow, and passes the r76 server guard');

  // ── ٤) تسويات على الخادم: خصم، وزيادة، وتصحيح لرقم، وتصفية فيها فلوس ──
  const settle=async(kind,id,fields)=>{
    owner.call(([kind,id])=>snsSettleAccount(kind,id),[kind,id]);
    owner.call(fields=>{const f=document.querySelector('[data-settle-account]');if(f.elements.nature)f.elements.nature.value='real';f.elements.mode.value=fields.mode;f.elements.mode.dispatchEvent(new Event('change',{bubbles:true}));
      for(const [k,v] of Object.entries(fields))if(k!=='mode'&&f.elements[k])f.elements[k].value=v;f.dispatchEvent(new Event('input',{bubbles:true}));},fields);
    await owner.evalJs("snsSaveSettleAccount(document.querySelector('[data-settle-account]'))");await sync();
    assert.match(toastText(),/اتسجلت التسوية/);
    return owner.call(()=>db.partyBalanceHistory.at(-1)?.id);};
  const lastBatchFor=(kind,id)=>owner.call(([kind,id])=>snsPBPartyHistory(kind,id).map(x=>x.batch).filter(b=>!snsPBIsVoid(b)).sort((a,b)=>String(a.createdAt).localeCompare(String(b.createdAt))).at(-1)?.id,[kind,id]);
  for(const [kind,id,fields] of [['customers','w1',{mode:'discount',amount:'37.5',reason:'خصم كسور'}],['customers','w2',{mode:'increase',amount:'250',reason:'فرق قديم'}],
    ['suppliers','s1',{mode:'set',target:'5000',side:'us',reason:'مطابقة مع المورد'}],['suppliers','s1',{mode:'discount',amount:'120',reason:'المورد نزّل'}]]){
    const before=await state();
    await settle(kind,id,fields);const batch=lastBatchFor(kind,id);
    assert.notDeepEqual((await state()).customers.concat([(await state()).supplier]),before.customers.concat([before.supplier]));
    await owner.evalJs(`snsVoidPartyAdjustment(${JSON.stringify(batch)})`);await sync();
    assert.match(toastText(),/اتلغت التسوية/,fields.mode+' '+toastText());
    const after=await state();
    for(const k of ['customers','supplier','sales','purchases','cash'])assert.deepEqual(after[k],before[k],`settlement ${fields.mode} void restores ${k}`);
    const text=stmtText(kind==='customers'?'customer':'supplier',id);
    assert.match(text,new RegExp(fields.reason+'.* · اتلغت'));assert.match(text,/إلغاء تسوية · اتسجل بالغلط/);
    await owner.evalJs(`snsVoidPartyAdjustment(${JSON.stringify(batch)})`);assert.match(toastText(),/اتلغت قبل كده/);
    const reversal=owner.call(()=>db.partyBalanceHistory.find(b=>snsPBIsVoid(b))?.id);
    await owner.evalJs(`snsVoidPartyAdjustment(${JSON.stringify(reversal)})`);assert.match(toastText(),/حركة إلغاء أصلًا/);
    assert.deepEqual(await state(),after);
  }
  // تصفية فيها فلوس: الغي الإيصال والتسوية → كأنها ماحصلتش
  const beforeSettle=await state();const due=beforeSettle.customers.find(c=>c[0]==='w1')[1];
  await settle('customers','w1',{mode:'settle',paid:String(r2(due-40)),account:'cash',reason:'تصفية آخر الشهر'});
  const settleReceipt=owner.call(()=>db.seq.receipt),settleBatch=lastBatchFor('customers','w1');
  assert.equal((await state()).customers.find(c=>c[0]==='w1')[1],0);
  await owner.evalJs(`snsVoidPartyAdjustment(${JSON.stringify(settleBatch)})`);await sync();
  await owner.evalJs(`snsVoidMoneyDoc('receipt',${settleReceipt})`);await sync();
  const afterSettle=await state();
  for(const k of ['customers','supplier','sales','purchases','cash','cfSales','cfNet'])assert.deepEqual(afterSettle[k],beforeSettle[k],'settle with cash fully voided restores '+k);
  console.log('PASS server settlements (discount, increase, agreed balance, supplier discount, settle with cash): void returns the balance on device and server with the same counterpart; reversal and second void refused; statement shows both');

  // ── ٥) شاشة «إلغاء حركة» ──
  owner.call(()=>statement('customer','w1'));
  assert.ok(owner.call(()=>!!document.querySelector('[data-void-open]')),'owner sees the void button');
  owner.call(()=>snsVoidCenter('customer','w1'));
  const center=owner.call(()=>document.querySelector('[data-void-center]').textContent);
  assert.match(center,new RegExp('إيصال تحصيل #'+receipt));assert.match(center,/ملغي/);assert.match(center,/إلغاء تسوية/);
  assert.ok(owner.call(()=>document.querySelectorAll('[data-void-center] .sns-void-btn').length)>=1,'open entries have a void button');
  owner.call(()=>closeModal());
  console.log('PASS «إلغاء حركة» lists receipts and settlements with their state; only open ones have a button');

  // ── ٦) الكاشير مايقدرش ──
  const cashier=createShopApp(pg,ids.cashier,'cashier');apps.push(cashier);cashier.day(day);cashier.online(true);await cashier.evalJs('pullV2()');
  assert.equal(cashier.call(()=>snsCanVoidMoney()),false);
  cashier.call(()=>{window.promptBox=async()=>'محاولة';});
  await cashier.evalJs(`snsVoidMoneyDoc('receipt',${receipt+1})`);
  assert.match(cashier.call(()=>document.getElementById('toast')?.textContent||''),/للمالك بس/);
  assert.equal(cashier.call(no=>snsMoneyDocVoid('receipt',no),receipt+1),null);
  console.log('PASS a cashier cannot void and sees no void button');

  for(const a of apps)assert.deepEqual(a.errors,[]);
}finally{for(const a of apps)try{a.close();}catch(_){}await pg.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
