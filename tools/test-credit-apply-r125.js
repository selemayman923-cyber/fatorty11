// r125 — من فحص تاجر الأقمشة (AUDIT-fabric.md):
// 5.2 🐞 الورشة دفعت مقدم وبعدين اشترت آجل → رصيدها صح بس الفاتورة فضلت «باقي» للأبد (حاصل عند عمر حسني #65 و#66).
// 5.5 🐞 نفس الحاجة مع الدفعة المقدمة للمورد.
// 5.6/9.5 🟡 تقفيل اليوم: تحصيل وعرابين جوّه «داخل».
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const plain=v=>JSON.parse(JSON.stringify(v));const r2=v=>Math.round(v*100)/100+0;
(async()=>{const pg=await createAccountingDatabase();const apps=[];try{
  for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  await pg.exec(await fs.readFile('tools/fixtures/stock-reservations.sql.reference','utf8'));
  for(const f of ['sns-r75-stock-integrity.sql','sns-r76-supplier-finance.sql','sns-r117-cairo-date.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  const day=(await pg.query('select current_date::text d')).rows[0].d;
  const A=createShopApp(pg,ids.owner,'manager');apps.push(A);A.day(day);A.online(true);
  A.call(()=>{snsSetActivity('upholstery');db.branches=[{id:'main',name:'الفرع الرئيسي'}];db.settings.activeBranch='main';
    db.products=[{id:'fm',name:'فوم أصفر',unit:'لوح',qty:500,bq:{main:500},cost:130,price:150},{id:'dm',name:'دمور',unit:'متر',qty:100,bq:{main:100},cost:20,price:30}];
    db.customers=[{id:'w',name:'ورشة الأمل',phone:'01100000001',balance:0},{id:'om',name:'عمر',phone:'01100000002',balance:0},{id:'old',name:'ورشة قديمة',phone:'01100000003',balance:0}];
    db.suppliers=[{id:'s',name:'مصنع',phone:'01200000001',balance:0}];
    db.cash=[{id:'open',type:'in',amount:50000,desc:'رصيد أول',date:today(),acct:'cash'}];
    _rebuildCustIdx();_rebuildProdIdx();window.confirmBox=async()=>true;window.fatAskAccount=async()=>'cash';});
  await A.sync();const settle=async(app=A)=>{await app.evalJs('snsWaitForSync(CURRENT_ORG)');await app.sync();};
  const sell=(app,cust,q,pay)=>app.call(([cust,q,pay])=>{go('pos');cart=[{lid:uid(),pid:'fm',qty:q}];renderCart();
    const s=document.getElementById('posCustomer');s.value=cust;s.dispatchEvent(new Event('change',{bubbles:true}));
    const p=document.getElementById('posPay');p.value=pay;p.dispatchEvent(new Event('change',{bubbles:true}));
    const n=db.sales.length;posCheckout();try{closeModal();}catch(_){}return db.sales.length>n?db.sales.at(-1).id:null;},[cust,q,pay]);
  const pay=async(app,cust,amount)=>{app.call(v=>{window.promptBox=async()=>String(v);},amount);await app.evalJs(`snsSettleParty('sale','${cust}')`);};
  const srv=async()=>{const rows=(await pg.query("select kind,local_id,data from public.v2_records where org_id=$1 and kind in ('customers','suppliers','sales','purchases','cash')",[ids.mainShop])).rows;
    const one=(k,id)=>rows.find(r=>r.kind===k&&r.local_id===id)?.data;return {one,count:k=>rows.filter(r=>r.kind===k).length};};
  const ledger=(app,kind,id)=>app.call(([kind,id])=>snsPartyLedgerBalance(kind,(kind==='customer'?findCustomer:findSupplier)(id)),[kind,id]);

  // ١) المالك: عربون 1000 ثم فاتورة آجل 600 → الفاتورة بتتقفل من الرصيد لوحدها
  await pay(A,'w',1000);await settle();
  const cashRows=A.call(()=>db.cash.length);
  const s1=sell(A,'w',4,'credit');await settle();
  assert.equal(A.call(id=>db.sales.find(x=>x.id===id).dueAmount,s1),600,'the sale itself is saved as usual (no second write during checkout)');
  A.call(()=>{go('pos');const s=document.getElementById('posCustomer');s.value='w';s.dispatchEvent(new Event('change',{bubbles:true}));renderPosMemberCard();});
  const hint=plain(A.call(()=>{const b=document.querySelector('[data-pos-credit-apply]');return b?{amount:+b.dataset.posCreditApply,button:!!b.querySelector('button')}:null;}));
  assert.deepEqual(hint,{amount:600,button:true},'cashier screen: prepaid credit can settle 600');
  A.call(()=>document.querySelector('[data-pos-credit-apply] button').click());await settle();
  assert.equal(A.call(()=>document.querySelector('[data-pos-credit-apply]')),null,'hint gone');
  let inv=plain(A.call(id=>{const s=db.sales.find(x=>x.id===id);return {due:s.dueAmount,paid:s.paidAmount,fromCredit:s.creditApplied,total:s.total};},s1));
  assert.deepEqual(inv,{due:0,paid:600,fromCredit:600,total:600},'invoice closed from the advance');
  assert.equal(A.call(()=>findCustomer('w').balance),-400,'customer still has 400 credit');
  assert.equal(A.call(()=>db.cash.length),cashRows,'no money moved');
  assert.equal(ledger(A,'customer','w'),-400,'statement agrees');
  let S=await srv();assert.equal(S.one('sales',s1).dueAmount,0);assert.equal(+S.one('customers','w').balance,-400);
  assert.match(A.call(id=>snsCreditDocHtml(db.sales.find(x=>x.id===id)),s1),/اتقفل من رصيده المقدم/);
  // الإلغاء كان هيطلّع 600 من الدرج ومايرجّعش رصيد الورشة (اتمسك في فوضى r114 seed 23)
  const cashNow=A.call(()=>cashBalance());
  await A.evalJs(`delSale('${s1}','تجربة')`);
  assert.equal(A.call(id=>!!db.sales.find(x=>x.id===id).voided,s1),false,'void refused');
  assert.match(A.call(()=>document.getElementById('toast')?.textContent||''),/عليها تحصيل/);
  assert.equal(A.call(()=>cashBalance()),cashNow);
  assert.match(A.call(id=>snsSaleCorrectionBlockers(db.sales.find(x=>x.id===id)).join(' '),s1),/اتقفل منها مبلغ من رصيد العميل المقدم/);
  console.log('PASS owner credit sale to a workshop that paid in advance: the cashier screen offers to close it from the credit, one press closes it (balance −400 stays, no money moves, statement and server agree)');

  // ٢) الكاشير بيبيع آجل لنفس الورشة → الفاتورة مفتوحة (الخادم مش بيسمح للكاشير)، والمالك بيقفلها من الكشف
  const C=createShopApp(pg,ids.cashier,'cashier');apps.push(C);C.day(day);C.online(true);await C.hydrateFromDatabase();
  C.call(()=>{window.confirmBox=async()=>true;window.fatAskAccount=async()=>'cash';db.settings.activeBranch='main';});
  const s2=sell(C,'w',2,'credit');assert.ok(s2,'cashier sold on credit');await settle(C);
  await A.hydrateFromDatabase();A.call(()=>{window.confirmBox=async()=>true;});
  assert.equal(A.call(id=>db.sales.find(x=>x.id===id).dueAmount,s2),300,'cashier invoice still open');
  A.call(()=>statement('customer','w'));
  const note=plain(A.call(()=>{const b=document.querySelector('[data-credit-apply]');return b?{amount:+b.dataset.creditApply,text:b.textContent.replace(/\s+/g,' ')}:null;}));
  assert.equal(note.amount,300);assert.match(note.text,/1 فاتورة لسه مكتوب عليها «باقي»/);
  await A.evalJs("snsApplyPartyCreditAsk('customer','w')");await settle();
  assert.equal(A.call(id=>db.sales.find(x=>x.id===id).dueAmount,s2),0);assert.equal(A.call(()=>findCustomer('w').balance),-100);
  S=await srv();assert.equal(S.one('sales',s2).dueAmount,0);assert.equal(+S.one('customers','w').balance,-100);
  assert.equal(A.call(()=>document.querySelector('[data-credit-apply]')),null,'notice gone');
  console.log('PASS a cashier credit sale stays open, the owner sees «can be settled from the credit» in the statement and closes it in one press (server accepts)');

  // ٣) نفس شكل عمر حسني: فاتورتين، تحصيل أكتر من المستحق، وبعدين فاتورتين آجل
  const o1=sell(A,'om',10,'credit');assert.ok(o1);await settle();
  await pay(A,'om',5000);await settle();             // 1500 فاتورة + 3500 رصيد ليه
  const balBefore=A.call(()=>findCustomer('om').balance);
  A.call(()=>{window._noAuto=true;});
  const C2=C;await C2.hydrateFromDatabase();C2.call(()=>{window.confirmBox=async()=>true;db.settings.activeBranch='main';});
  const o2=sell(C2,'om',1,'credit'),o3=sell(C2,'om',2,'credit');await settle(C2);
  await A.hydrateFromDatabase();A.call(()=>{window.confirmBox=async()=>true;});
  assert.deepEqual(plain(A.call(([a,b])=>[db.sales.find(x=>x.id===a).dueAmount,db.sales.find(x=>x.id===b).dueAmount],[o2,o3])),[150,300]);
  const omBal=A.call(()=>findCustomer('om').balance);assert.equal(omBal,r2(balBefore+450));
  assert.equal(A.call(()=>snsPartyUnappliedCredit('customer',findCustomer('om'))),450);
  A.call(()=>snsApplyPartyCredit('customer','om'));await settle();
  assert.deepEqual(plain(A.call(([a,b])=>[db.sales.find(x=>x.id===a).dueAmount,db.sales.find(x=>x.id===b).dueAmount],[o2,o3])),[0,0]);
  assert.equal(A.call(()=>findCustomer('om').balance),omBal,'balance untouched');assert.equal(ledger(A,'customer','om'),omBal);
  console.log('PASS the «عمر حسني» case: collected more than due, then two credit invoices by the cashier → both close from his credit, balance unchanged');

  // ٤) دين قديم أكبر من العربون: مفيش حاجة تتقفل غلط
  A.call(()=>{const c=findCustomer('old');c.balance=5000;save();});await settle();
  const ol=sell(A,'old',4,'credit');assert.ok(ol);await settle();
  assert.equal(A.call(id=>db.sales.find(x=>x.id===id).dueAmount,ol),600,'old debt is bigger than any credit: nothing auto-settled');
  await pay(A,'old',1000);await settle();
  assert.equal(A.call(id=>db.sales.find(x=>x.id===id).dueAmount,ol),0,'the payment went to the invoice');
  assert.equal(A.call(()=>snsPartyUnappliedCredit('customer',findCustomer('old'))),0,'the advance pays the old debt first, nothing to settle');
  console.log('PASS a workshop with an older debt bigger than its payment gets nothing settled by mistake');

  // ٥) المورد: دفعة مقدمة 5000 وبعدين فاتورة شراء آجل 2000
  A.call(()=>snsSupplierFinance('advance','s'));
  A.call(()=>{const f=document.querySelector('[data-supplier-finance]');f.elements.amount.value='5000';f.elements.reason.value='مقدم';});
  await A.evalJs("snsSaveSupplierFinance(document.querySelector('[data-supplier-finance]'))");await settle();
  const bought=await A.evalJs(`(async()=>{go('purchases');invoiceForm('purchase',null,'s');invLines=[{pid:'dm',qty:100,price:20}];renderInvLines();calcInv();
    const pm=document.getElementById('inv_pm');if(pm){pm.value='credit';pm.dispatchEvent(new Event('change',{bubbles:true}));}const n=db.purchases.length;await saveInvoice();try{closeModal();}catch(_){}return db.purchases.length>n?db.purchases.at(-1).id:null;})()`);
  assert.ok(bought);await settle();
  assert.equal(A.call(()=>findSupplier('s').balance),-3000);
  assert.equal(A.call(()=>snsPartyUnappliedCredit('supplier',findSupplier('s'))),2000);
  A.call(()=>snsApplyPartyCredit('supplier','s'));await settle();
  S=await srv();assert.equal(S.one('purchases',bought).dueAmount,0,'server accepts the purchase settled from the advance');
  assert.equal(+S.one('suppliers','s').balance,-3000);assert.equal(ledger(A,'supplier','s'),-3000);
  console.log('PASS supplier advance: the credit purchase closes from the advance (supplier still has 3,000 of ours), server accepts');

  // ٧) تقفيل اليوم مفصّل
  const z=plain(A.call(()=>snsZPartyMoney(today())));
  assert.ok(z.collected>0&&z.advances>0&&z.supplierPaid>=5000,JSON.stringify(z));
  A.call(()=>{go('zreport');});
  assert.match(A.call(()=>document.querySelector('[data-z-party-money]')?.textContent||''),/تحصيل فواتير آجل قديمة[\s\S]*دفعات مقدمة وتحصيل عام[\s\S]*اتدفع للموردين/);
  console.log('PASS day close shows collections on old credit invoices, advances and supplier payments apart from the drawer total');
}finally{for(const a of apps)try{a.close();}catch(_){} await pg.close();}process.exit(0);})().catch(e=>{console.error(e);process.exit(1);});
