// r169: «تصحيح غلط قديم في الرصيد» مايبقاش مصروف: يروح «مقابل الأرصدة الافتتاحية» (3350) والربح مايتأثرش.
// وتسوية قديمة اتسجلت مصروف بالغلط (زي رافت لبن عند التقوى) تتنقل بقيد واحد، فالربح يتصلّح والرصيد زي ما هو.
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const plain=v=>JSON.parse(JSON.stringify(v));
(async()=>{const pg=await createAccountingDatabase();
  for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  await pg.exec(await fs.readFile('tools/fixtures/stock-reservations.sql.reference','utf8'));
  for(const f of ['sns-r75-stock-integrity.sql','sns-r76-supplier-finance.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  const day=(await pg.query('select current_date::text as d')).rows[0].d;
  const M=createShopApp(pg,ids.owner,'manager');M.day(day);M.online(true);
  M.call(()=>{snsSetActivity('upholstery');db.branches=[{id:'main',name:'الفرع الرئيسي'}];db.settings.activeBranch='main';
    db.suppliers=[{id:'s1',name:'رافت لبن',phone:'01200000001',balance:-50000,openingBalance:-50000,openingDate:today()},{id:'s2',name:'فودافون كاش',phone:'01200000002',balance:-14670,openingBalance:-14670,openingDate:today()}];
    db.customers=[];db.cash=[{id:'open',type:'in',amount:20000,desc:'رصيد أول',date:today(),acct:'cash'}];window.confirmBox=async()=>true;});
  await M.sync();
  const settle=async(id,fields)=>{M.call(id=>snsSettleAccount('suppliers',id),id);
    M.call(fields=>{const f=document.querySelector('[data-settle-account]');for(const [k,v] of Object.entries(fields))f.elements[k].value=v;f.dispatchEvent(new Event('input',{bubbles:true}));},fields);
    const preview=M.call(()=>document.querySelector('[data-settle-preview]').textContent.replace(/\s+/g,' ').trim());
    await M.evalJs("snsSaveSettleAccount(document.querySelector('[data-settle-account]'))");await M.sync();return preview;};
  const profit=()=>M.call(()=>r2(fatFinStatements(today(),today()).netProfit));
  const bal=()=>M.call(()=>fatTrialBalance('','').balanced);
  const p0=profit();
  // 1) رافت لبن: الرصيد كان متسجل بالعكس (−50,000) والصح 50,000 عليك ليه — تصحيح غلط
  const pv=await settle('s1',{mode:'set',target:'50000',side:'us',nature:'fix',reason:'الرصيد كان متسجل بالعكس'});
  assert.match(pv,/تصحيح رصيد/);
  assert.equal(M.call(()=>findSupplier('s1').balance),50000);
  assert.equal(+(await pg.query(`select data->>'balance' b from v2_records where kind='suppliers' and local_id='s1'`)).rows[0].b,50000,'server');
  assert.equal(profit(),p0,'a correction does not touch profit');assert.equal(bal(),true);
  // 2) فودافون كاش اتصفّر بالطريقة القديمة (مصروف) ← الربح نزل 14,670 ← «كانت تصحيح غلط» ← الربح يرجع
  await settle('s2',{mode:'set',target:'0',side:'us',nature:'real',reason:'تصفير'});
  assert.equal(profit(),Math.round((p0-14670)*100)/100,'old way: booked as expense');
  M.call(()=>snsVoidCenter('supplier','s2'));
  const bid=M.call(()=>document.querySelector('[data-reclass]')?.dataset.reclass||'');assert.ok(bid,'reclass button shown');
  await M.evalJs(`snsReclassPartyAdjustment(${JSON.stringify(bid)})`);await M.evalJs('snsWaitForSync(CURRENT_ORG)');await M.sync();
  assert.equal(profit(),p0,'profit corrected');assert.equal(M.call(()=>findSupplier('s2').balance),0,'balance unchanged');assert.equal(bal(),true,'trial balance still balanced');
  assert.ok(M.call(()=>!!document.querySelector('[data-reclassed]')),'shows moved');
  const j=(await pg.query(`select count(*)::int n from v2_records where kind='journal' and data->>'reclassOf'=$1`,[bid])).rows[0].n;assert.equal(j,1,'journal entry on the server');
  const before=M.call(()=>db.journal.length);await M.evalJs(`snsReclassPartyAdjustment(${JSON.stringify(bid)})`);assert.equal(M.call(()=>db.journal.length),before,'cannot move twice');
  // التسوية بتاعة رافت (تصحيح أصلاً) مالهاش زرار نقل
  M.call(()=>snsVoidCenter('supplier','s1'));assert.equal(M.call(()=>document.querySelectorAll('[data-reclass]').length),0);
  assert.deepEqual(M.errors||[],[]);console.log('settle fix r169 OK');process.exit(0);
})().catch(e=>{console.error(e);process.exit(1);});
