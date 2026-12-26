// r134 (المرحلة 3، بند 2 — صاحب المحل عايز أجندة شيكات):
// شيك من ورشة: حسابها بيقل يوم الاستلام، والفلوس ماتدخلش الخزنة ولا البنك غير يوم «اتصرف». المرفوض بيرجع على حسابها ويبان في الكشف.
// شيك لمورد: حسابه بيقل يوم الإصدار، والبنك مايتخصمش غير يوم الصرف. تظهير شيك ورشة لمورد. تنبيه قبل الاستحقاق بيومين وفي التقفيلة.
// كله على الخادم من المالك ومن المحاسب (sns_apply_changes_checked)، والرصيد = الكشف = الخادم، والقيود متوازنة.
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
    db.customers=[{id:'w',name:'ورشة الأمل',phone:'01100000001',balance:2000,openingBalance:2000,openingDate:today()}];
    db.suppliers=[{id:'s',name:'مصنع المحلة',phone:'01200000001',balance:1500,openingBalance:1500,openingDate:today()}];
    db.banks=[{id:'b1',name:'بنك مصر',opening:0}];
    db.cash=[{id:'open',type:'in',amount:5000,note:'رصيد أول',date:today(),acct:'cash'}];
    _rebuildCustIdx();window.confirmBox=async()=>true;});
  await A.sync();
  const settle=async(app=A)=>{await app.evalJs('snsWaitForSync(CURRENT_ORG)');await app.sync();};
  const srv=async(kind,id)=>r2(+(await pg.query('select data from public.v2_records where org_id=$1 and kind=$2 and local_id=$3',[ids.mainShop,kind,id])).rows[0].data.balance);
  const state=async(app=A)=>{const s=plain(app.call(()=>({w:r2(findCustomer('w').balance),wStmt:snsPartyLedgerBalance('customer',findCustomer('w')),s:r2(findSupplier('s').balance),sStmt:snsPartyLedgerBalance('supplier',findSupplier('s')),
      cash:r2(cashBalance()),bank:r2(bankBalance('b1')),balanced:fatTrialBalance('','').balanced})));
    return {...s,wSrv:await srv('customers','w'),sSrv:await srv('suppliers','s')};};
  const addCheque=async(app,dir,party,no,amount,dueOffset)=>{app.call(([dir,party,no,amount,dueOffset])=>{go('cheques');snsChequeForm(dir);const f=document.querySelector('[data-cheque-form]');
      f.elements.party.value=party;f.elements.no.value=no;f.elements.bank.value='بنك القاهرة';f.elements.amount.value=String(amount);
      const d=new Date(today()+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+dueOffset);f.elements.due.value=d.toISOString().slice(0,10);},[dir,party,no,amount,dueOffset]);
    await app.evalJs("snsSaveCheque(document.querySelector('[data-cheque-form]'))");await settle(app);return app.call(no=>snsChequeRows().find(r=>r.cheque.no===no)?.id,no);};
  const clear=async(app,id,acct)=>{app.call(([id,acct])=>{snsChequeClearForm(id);document.querySelector('[data-cheque-clear] select').value=acct;},[id,acct]);await app.evalJs("snsChequeClear(document.querySelector('[data-cheque-clear]'))");await settle(app);};
  const bounce=async(app,id)=>{await app.evalJs(`snsChequeBounce('${id}')`);await settle(app);};
  const endorse=async(app,id,sid)=>{app.call(([id,sid])=>{snsChequeEndorseForm(id);document.querySelector('[data-cheque-endorse] select').value=sid;},[id,sid]);await app.evalJs("snsChequeEndorse(document.querySelector('[data-cheque-endorse]'))");await settle(app);};

  // ١) المالك يستلم شيك 600 يستحق بكرة
  const c1=await addCheque(A,'in','w','1001',600,1);
  let st=await state();
  assert.deepEqual([st.w,st.wStmt,st.wSrv,st.cash,st.bank,st.balanced],[1400,1400,1400,5000,0,true],'customer drops by 600 at once; drawer and bank untouched; server agrees');
  A.call(()=>go('dashboard'));await tick();
  assert.match(A.call(()=>document.querySelector('[data-cheque-alert]')?.textContent||''),/1 شيك مستحق خلال يومين · ورشة الأمل 600\.00 ج\.م \(فاضل 1 يوم\)/);
  A.call(()=>go('zreport'));
  assert.match(A.call(()=>document.querySelector('[data-z-party-money]').textContent),/شيكات استلمتها من ورش \(لسه مادخلتش الدرج\)600\.00/);
  assert.match(A.call(()=>document.querySelector('[data-z-cheques-due]').textContent),/ورشة الأمل 600\.00 ج\.م \(فاضل 1 يوم\)/);
  console.log('PASS receive: the workshop balance drops by 600 now, cash and bank do not move, a «due within two days» bar shows on the dashboard and in the day close');

  // ٢) اتصرف في البنك
  await clear(A,c1,'b1');st=await state();
  assert.deepEqual([st.w,st.wSrv,st.cash,st.bank,st.balanced],[1400,1400,5000,600,true],'money reaches the bank only when cleared');
  assert.equal(A.call(id=>snsChequeStatus(snsChequeRows().find(r=>r.id===id)),c1),'cleared');
  console.log('PASS cleared: 600 enters the bank on clearing day; the workshop balance does not move again');

  // ٣) شيك 300 اترفض → يرجع على حسابها ويبان في الكشف
  const c2=await addCheque(A,'in','w','1002',300,5);assert.equal((await state()).w,1100);
  await bounce(A,c2);st=await state();
  assert.deepEqual([st.w,st.wStmt,st.wSrv,st.cash,st.bank,st.balanced],[1400,1400,1400,5000,600,true]);
  const rows=plain(A.call(()=>snsPartyStatementRows('customer',findCustomer('w')).map(r=>[r.desc,r2(+r.debit||0),r2(+r.credit||0)])));
  assert.ok(rows.some(([d,dr,cr])=>/شيك من ورشة الأمل · رقم 1002/.test(d)&&cr===300),'the cheque shows on the statement');
  assert.ok(rows.some(([d,dr,cr])=>/شيك رقم 1002 اترفض — المبلغ رجع على الحساب/.test(d)&&dr===300),'and its bounce shows too');
  console.log('PASS bounced: 300 goes back on the workshop account; the statement shows the cheque and the bounce; server agrees');

  // ٤) تظهير شيك 200 للمورد
  const c3=await addCheque(A,'in','w','1003',200,10);await endorse(A,c3,'s');st=await state();
  assert.deepEqual([st.w,st.wSrv,st.s,st.sStmt,st.sSrv,st.cash,st.bank,st.balanced],[1200,1200,1300,1300,1300,5000,600,true]);
  console.log('PASS endorsed: a workshop cheque of 200 pays the supplier (workshop −200, supplier −200), no cash moves');

  // ٥) شيك لمورد 250: حسابه بيقل دلوقتي والبنك يوم الصرف
  const c4=await addCheque(A,'out','s','5001',250,3);st=await state();
  assert.deepEqual([st.s,st.sSrv,st.bank],[1050,1050,600]);
  await clear(A,c4,'b1');st=await state();assert.deepEqual([st.s,st.sSrv,st.bank,st.balanced],[1050,1050,350,true]);
  const c5=await addCheque(A,'out','s','5002',100,3);await bounce(A,c5);st=await state();
  assert.deepEqual([st.s,st.sStmt,st.sSrv,st.bank,st.balanced],[1050,1050,1050,350,true]);
  console.log('PASS supplier cheques: the supplier drops on issue, the bank pays only on clearing, a bounced one goes back on the supplier account');

  // ٦) المحاسب على الخادم
  const C=createShopApp(pg,ids.accountant,'accountant');apps.push(C);C.day(day);C.online(true);await C.evalJs('pullV2()');C.call(()=>{window.confirmBox=async()=>true;});
  assert.equal(C.call(()=>{go('cheques');return current;}),'cheques','the accountant opens the cheques screen');
  const a1=await addCheque(C,'in','w','2001',400,2);const a2=await addCheque(C,'in','w','2002',150,2);
  assert.equal(C.call(()=>{go('cheques');return !!document.querySelector('[data-cheque-act=bounce]');}),false,'no «bounced» button for the accountant');
  await bounce(C,a2);assert.match(C.call(()=>document.getElementById('toast').textContent),/رفض الشيك بيرجّع المبلغ على الحساب، وده لصاحب المحل/);
  await clear(C,a1,'cash');
  const a3=await addCheque(C,'in','w','2003',100,2);await endorse(C,a3,'s');
  const a4=await addCheque(C,'out','s','6001',50,2);
  const sc=await state(C);
  assert.deepEqual([sc.w,sc.wStmt,sc.wSrv,sc.s,sc.sStmt,sc.sSrv,sc.cash,sc.bank,sc.balanced],[550,550,550,900,900,900,5400,350,true],'the server accepts every accountant cheque move');
  await A.evalJs('pullV2()');await bounce(A,a2);const sb2=await state();assert.deepEqual([sb2.w,sb2.wStmt,sb2.wSrv],[700,700,700],'the owner records the bounce');
  await C.evalJs('pullV2()');
  assert.equal(C.call(()=>(snsReadOutbox?.()||[]).length),0,'nothing stuck in the outbox');
  const sa=await state(C);assert.deepEqual([sa.w,sa.s,sa.cash,sa.bank],[700,900,5400,350],'accountant device sees the owner bounce');
  console.log('PASS accountant: receive, clear to cash, endorse and supplier cheques are accepted by the server; a bounce (raises the account) is the owner\'s; device = statement = server; books balanced');

  // ٧) الكاشير مايشوفش الشيكات
  const K=createShopApp(pg,ids.cashier,'cashier');apps.push(K);K.day(day);K.online(true);await K.evalJs('pullV2()');
  assert.equal(K.call(()=>snsViewAccess('cheques')),'denied');
  console.log('PASS the cashier cannot open cheques');
}finally{for(const a of apps)try{a.close();}catch(_){} await pg.close();}process.exit(0);})().catch(e=>{console.error(e);process.exit(1);});
