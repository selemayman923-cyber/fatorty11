// r126-1 (فحص 2.2): مرتجع فاتورة متحصّلة كان بيرجّع كاش بس. دلوقتي: «رجّعه كاش» أو «خليه رصيد على حسابه».
// الرصيد بيزيد للورشة، والدرج صافيه صفر، والقيد 4300/1300، وبيظهر في الكشف وتقفيل اليوم — من المالك ومن المحاسب على الخادم.
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const plain=v=>JSON.parse(JSON.stringify(v));const r2=v=>Math.round(v*100)/100+0;
(async()=>{const pg=await createAccountingDatabase();const apps=[];try{
  for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  await pg.exec(await fs.readFile('tools/fixtures/stock-reservations.sql.reference','utf8'));
  for(const f of ['sns-r75-stock-integrity.sql','sns-r76-supplier-finance.sql','sns-r117-cairo-date.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  const day=(await pg.query('select current_date::text d')).rows[0].d;
  const A=createShopApp(pg,ids.owner,'manager');apps.push(A);A.day(day);A.online(true);
  A.call(()=>{snsSetActivity('upholstery');db.branches=[{id:'main',name:'الرئيسي'}];db.settings.activeBranch='main';
    db.products=[{id:'fm',name:'فوم أصفر',unit:'لوح',qty:100,bq:{main:100},cost:130,price:150}];
    db.customers=[{id:'w',name:'ورشة الأمل',phone:'01100000001',balance:0},{id:'k',name:'زبون',phone:'01100000002',balance:0}];
    db.cash=[{id:'open',type:'in',amount:5000,desc:'رصيد أول',date:today(),acct:'cash'}];
    _rebuildCustIdx();_rebuildProdIdx();window.confirmBox=async()=>true;window.fatAskAccount=async()=>'cash';});
  await A.sync();const settle=async(app=A)=>{await app.evalJs('snsWaitForSync(CURRENT_ORG)');await app.sync();};
  const sell=(app,cust,q,pay)=>app.call(([cust,q,pay])=>{go('pos');cart=[{lid:uid(),pid:'fm',qty:q}];renderCart();
    const s=document.getElementById('posCustomer');s.value=cust;s.dispatchEvent(new Event('change',{bubbles:true}));
    const p=document.getElementById('posPay');p.value=pay;p.dispatchEvent(new Event('change',{bubbles:true}));
    const n=db.sales.length;posCheckout();try{closeModal();}catch(_){}return db.sales.length>n?db.sales.at(-1).id:null;},[cust,q,pay]);
  const doReturn=async(app,saleId,q,choice)=>{
    const shown=app.call(([id,q,choice])=>{returnForm('sale',id);retLines[0].ret=q;calcRet();const r=document.getElementById('retReason');if(r){if(![...r.options].some(o=>o.value==='عيب'))r.add(new Option('عيب','عيب'));r.value='عيب';}
      const box=document.querySelector('[data-return-credit]');if(box&&choice){const i=box.querySelector(`input[value=${choice}]`);i.checked=true;i.dispatchEvent(new Event('change',{bubbles:true}));}
      return box?box.textContent.replace(/\s+/g,' ').trim():null;},[saleId,q,choice]);
    const n=app.call(()=>db.returns.length);await app.evalJs('saveReturn()');try{app.call(()=>closeModal());}catch(_){}
    return {shown,saved:app.call(()=>db.returns.length)>n,rec:plain(app.call(()=>db.returns.at(-1)))};};
  const state=async(app=A)=>{const cust=plain(app.call(()=>({bal:findCustomer('w').balance,cash:cashBalance(),stmt:snsPartyLedgerBalance('customer',findCustomer('w'))})));
    const srv=(await pg.query("select data from public.v2_records where org_id=$1 and kind='customers' and local_id='w'",[ids.mainShop])).rows[0].data;return {...cust,server:r2(+srv.balance)};};

  // ١) المالك: فاتورة كاش 600 للورشة، مرتجع لوح، «خليه رصيد»
  const s1=sell(A,'w',4,'cash');await settle();
  const before=await state();
  let r=await doReturn(A,s1,1,'credit');await settle();
  assert.match(r.shown,/المبلغ 150\.00 ج\.م[\s\S]*رجّعه كاش للعميل[\s\S]*خليه رصيد على حسابه/);
  assert.ok(r.saved);assert.equal(r.rec.keptAsCredit,150);assert.ok(r.rec.creditReceiptNo,'collection receipt number');
  let after=await state();
  assert.deepEqual(after,{bal:-150,cash:before.cash,stmt:-150,server:-150},'workshop has 150 credit, drawer unchanged, statement and server agree');
  const posting=plain(A.call(()=>{const lines=[...db.returns.at(-1).posting.lines,...db.cash.filter(m=>m.returnCredit).flatMap(m=>m.postingLines)];const net={};for(const l of lines){net[l.code]=r2((net[l.code]||0)+(+l.debit||0)-(+l.credit||0));}return net;}));
  assert.equal(posting['4300'],150);assert.equal(posting['1300'],-150);assert.equal(posting['1100']||0,0,'drawer nets to zero');
  A.call(()=>statement('customer','w'));
  assert.match(A.call(()=>document.getElementById('modal').textContent.replace(/\s+/g,' ')),/مرتجع #\d+ اتساب رصيد لـ ورشة الأمل/);
  A.call(()=>closeModal());
  const z=plain(A.call(()=>snsZPartyMoney(today())));assert.equal(z.advances,150);assert.equal(z.refunds,150);
  console.log('PASS owner: a paid invoice return «kept as credit» gives the workshop 150 on account, the drawer nets to zero, books are 4300 debit / 1300 credit, statement + day close + server agree');

  // ٢) الرصيد ده بيقفل فاتورتها الجاية (r125)
  // r183: بيتقفل لوحده بعد المزامنة (مفيش زرار يتداس)
  const s2=sell(A,'w',1,'credit');await settle();
  assert.equal(A.call(()=>snsPartyUnappliedCredit('customer',findCustomer('w'))),0,'nothing left to settle by hand');
  assert.equal(A.call(id=>db.sales.find(x=>x.id===id).dueAmount,s2),0);assert.equal((await state()).bal,0);
  console.log('PASS the credit from the return settles the workshop\'s next credit invoice');

  // ٣) «رجّعه كاش» زي الأول بالظبط
  const s3=sell(A,'w',2,'cash');await settle();const b3=await state();
  r=await doReturn(A,s3,1,'cash');await settle();
  const a3=await state();assert.equal(a3.cash,r2(b3.cash-150));assert.equal(a3.bal,b3.bal);assert.equal(r.rec.keptAsCredit,undefined);
  console.log('PASS «refund in cash» behaves exactly as before');

  // ٤) زبون من غير حساب أو فاتورة عليها باقي: الاختيار مش بيظهر لو مفيش كاش هيرجع
  const s4=sell(A,'w',2,'credit');await settle();
  r=await doReturn(A,s4,1,null);await settle();
  assert.equal(r.shown,null,'return on an unpaid invoice just lowers what is due — no choice');
  console.log('PASS the choice only shows when money would go back');

  // ٥) المحاسب على الخادم
  const C=createShopApp(pg,ids.accountant,'accountant');apps.push(C);C.day(day);C.online(true);await C.evalJs('pullV2()');
  C.call(()=>{window.confirmBox=async()=>true;window.fatAskAccount=async()=>'cash';});
  const s5=sell(A,'w',2,'cash');await settle();await C.evalJs('pullV2()');
  const b5=await state(C);
  r=await doReturn(C,s5,2,'credit');assert.ok(r.saved,'accountant saved the return');await settle(C);
  const a5=await state(C);
  assert.equal(a5.bal,r2(b5.bal-300));assert.equal(a5.cash,b5.cash);assert.equal(a5.server,a5.bal,'server accepts the accountant\'s credit (no SNS_BALANCE_MOVEMENT_REQUIRED)');
  await A.evalJs('pullV2()');assert.equal((await state()).bal,a5.bal,'owner device sees it');
  console.log('PASS accountant: return kept as credit is accepted by the server (balance −300 for the workshop, drawer unchanged), and the owner device sees the same');
}finally{for(const a of apps)try{a.close();}catch(_){} await pg.close();}process.exit(0);})().catch(e=>{console.error(e);process.exit(1);});
