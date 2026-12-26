// r137 (المرحلة 3، بند 5 — شاشة جمعيات للجديد بس): القسط الشهري وعدد الشهور ودورك في القبض.
// القسط بيطلع من الخزنة (فلوس محوشة مش مصروف، فالربح مابيتأثرش)، والقبض بيدخل يوم دورك. تنبيه يوم القسط ويوم القبض.
// الجمعيات القديمة المسجلة كموردين ماتتلمسش. لصاحب المحل بس. على الخادم.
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
    db.suppliers=[{id:'old',name:'جمعية احمد هنداوي',phone:'',balance:2000}];db.banks=[{id:'b1',name:'بنك مصر',opening:0}];
    db.cash=[{id:'open',type:'in',amount:10000,note:'رصيد أول',date:today(),acct:'cash'}];});
  await A.sync();
  const settle=async()=>{await A.evalJs('snsWaitForSync(CURRENT_ORG)');await A.sync();};
  const oldSupplier=JSON.stringify(plain(A.call(()=>findSupplier('old'))));
  // جمعية 1000 × 10 شهور، دوري الشهر 3، بتبدأ الشهر ده
  A.call(()=>{go('circles');snsCircleForm();const f=document.querySelector('[data-circle-form]');f.elements.name.value='جمعية الحاج محمود';f.elements.amount.value='1000';f.elements.months.value='10';f.elements.turn.value='3';
    f.elements.start.value=today().slice(0,7);f.elements.day.value=String(+today().slice(8,10));});
  await A.evalJs("snsSaveCircle(document.querySelector('[data-circle-form]'))");await settle();
  const circle=plain(A.call(()=>snsCircles()[0]));
  assert.deepEqual([circle.name,circle.amount,circle.months,circle.turn],['جمعية الحاج محمود',1000,10,3]);
  A.call(()=>go('dashboard'));await tick();
  assert.match(A.call(()=>document.getElementById('snsCircleAlertBar')?.textContent||''),/قسط «جمعية الحاج محمود» 1,?000\.00 ج\.م · النهارده/);
  console.log('PASS a new circle (1000 × 10 months, my turn = month 3) is saved, and today\'s instalment shows on the dashboard');

  const pay=async acct=>{A.call(([id,acct])=>{go('circles');snsCircleMoveForm(id,'pay');document.querySelector('[data-circle-move] select').value=acct;},[circle.id,acct]);await A.evalJs("snsCircleMove(document.querySelector('[data-circle-move]'))");await settle();};
  const profit0=A.call(()=>{const t=fatTrialBalance('','');return t.rows.filter(r=>/مصروف|Expense/.test(r.name)).reduce((s,r)=>s+r.balDebit,0);});
  await pay('cash');await pay('cash');await pay('b1').catch(()=>{});
  let st=plain(A.call(id=>({cash:cashBalance(),paid:[...snsCirclePaidMonths(snsCircles()[0])],balanced:fatTrialBalance('','').balanced,
    expenses:fatTrialBalance('','').rows.filter(r=>/مصروف|Expense/.test(r.name)).reduce((s,r)=>s+r.balDebit,0),saved:fatTrialBalance('','').rows.find(r=>r.name==='جمعيات (فلوس محوشة)')?.balDebit||0}),circle.id));
  assert.deepEqual([st.cash,st.paid,st.balanced,st.expenses,st.saved],[8000,[1,2],true,profit0,2000],'two instalments from the drawer, the bank one is refused (no money there); booked as savings not expenses');
  assert.match(A.call(()=>document.getElementById('toast').textContent),/الحساب ده فيه/);
  console.log('PASS paying instalments takes them from the drawer, books them as «جمعيات (فلوس محوشة)» (no expense, profit unchanged); a bank with no money is refused');

  // القبض: 10,000 للخزنة
  A.call(id=>{go('circles');snsCircleMoveForm(id,'payout');},circle.id);await A.evalJs("snsCircleMove(document.querySelector('[data-circle-move]'))");await settle();
  st=plain(A.call(()=>({cash:cashBalance(),received:snsCircleReceived(snsCircles()[0]),saved:fatTrialBalance('','').rows.find(r=>r.name==='جمعيات (فلوس محوشة)')})));
  assert.equal(st.cash,18000);assert.equal(st.received,true);assert.equal(r2(st.saved.balCredit),8000,'paid 2000, received 10000 → owes the circle 8000 more');
  const srvCash=(await pg.query("select count(*)::int n from public.v2_records where org_id=$1 and kind='cash' and data ? 'circle'",[ids.mainShop])).rows[0].n;
  assert.equal(srvCash,3,'the server accepted the two instalments and the payout');
  assert.equal(JSON.stringify(plain(A.call(()=>findSupplier('old')))),oldSupplier,'the old circle recorded as a supplier is untouched');
  console.log('PASS the payout (10,000) comes into the drawer on my turn; the server has every move; the old «supplier» circle is untouched');

  // لصاحب المحل بس
  const K=createShopApp(pg,ids.cashier,'cashier');apps.push(K);K.day(day);K.online(true);await K.evalJs('pullV2()');
  const C=createShopApp(pg,ids.accountant,'accountant');apps.push(C);C.day(day);C.online(true);await C.evalJs('pullV2()');
  assert.equal(K.call(()=>snsViewAccess('circles')),'denied');assert.equal(C.call(()=>snsViewAccess('circles')),'denied');
  console.log('PASS circles are the owner\'s only (cashier and accountant cannot open them)');
}finally{for(const a of apps)try{a.close();}catch(_){} await pg.close();}process.exit(0);})().catch(e=>{console.error(e);process.exit(1);});
