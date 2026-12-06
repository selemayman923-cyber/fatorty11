const assert=require('node:assert/strict'),fs=require('node:fs/promises'),{randomUUID}=require('node:crypto');
const {ids,createAccountingDatabase,applyBatch,asActor}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const batch=(upserts,deletes=[])=>({p_batch:randomUUID(),p_upserts:upserts,p_deletes:deletes,p_settings:null,p_settings_base:null});
const entry=(kind,id,data,base=null)=>({kind,local_id:id,data,base});
(async()=>{
 const pg=await createAccountingDatabase();let owner,accountant;
 try{
  const sql=await fs.readFile('supabase/sns-r72-staff-finance.sql','utf8');await pg.exec(sql);await pg.exec(sql);
  owner=createShopApp(pg,ids.owner,'manager');owner.day('2026-11-01');owner.call(()=>{
   db.branches=[{id:'main',name:'الرئيسي'}];db.banks=[{id:'bank',name:'بنك',opening:10000,openingDate:'2026-11-01'}];
   db.employees=[{id:'employee',name:'موظف اختبار',salary:3000,payments:[]}];
  });await owner.sync();
  accountant=createShopApp(pg,ids.accountant,'accountant');accountant.day('2026-11-01');await accountant.hydrateFromDatabase();
  accountant.call(()=>{promptBox=async(message,opts)=>opts?.type==='number'?'200':'test';fatAskAccount=async()=> 'bank';});
  await accountant.evalJs("giveAdvance('employee')");accountant.loseReply();
  await assert.rejects(accountant.sync(),/reply lost after commit/);await accountant.sync();
  assert.equal(accountant.evalJs('empOutstandingAdvances(db.employees[0])'),200);
  accountant.call(()=>{promptBox=async()=> '50';});await accountant.evalJs("advRepay('employee')");await accountant.sync();
  assert.equal(accountant.evalJs('empOutstandingAdvances(db.employees[0])'),150);
  accountant.call(()=>{promptBox=async()=> '2026-11';});await accountant.evalJs("paySalary('employee')");
  accountant.setInput('sl_adv',150);accountant.setInput('sl_account','bank');await accountant.evalJs("confirmPaySalary('employee')");await accountant.sync();
  assert.equal(accountant.evalJs('empOutstandingAdvances(db.employees[0])'),0);
  const report=accountant.call(()=>({paid:db.employees[0].payments[0].amount,expense:db.expenses[0].amount,bank:bankBalance('bank'),balanced:fatTrialBalance('','').balanced}));
  assert.deepEqual(JSON.parse(JSON.stringify(report)),{paid:2850,expense:3000,bank:7000,balanced:true});
  console.log('PASS accountant advance 200, repay 50, salary gross 3000/net 2850; bank 7000; advance 0; balanced');
  const employee=(await pg.query("select data from public.v2_records where org_id=$1 and kind='employees' and local_id='employee'",[ids.mainShop])).rows[0].data;
  const reject=async(data,pattern=/SNS_STAFF_/)=>assert.rejects(applyBatch(pg,ids.accountant,ids.mainShop,batch([entry('employees','employee',data,employee)])),pattern);
  await reject({...employee,salary:9000},/SNS_STAFF_FINANCE_ONLY/);
  await reject({...employee,payments:[]},/SNS_STAFF_HISTORY_IMMUTABLE/);
  await reject({...employee,payments:[...employee.payments,{...employee.payments[0],id:'negative',month:'2026-12',inc:-1}]},/SNS_STAFF_INVALID_PAYROLL/);
  await reject({...employee,advances:[...employee.advances,employee.advances[0]]},/SNS_STAFF_MOVEMENT_DUPLICATE/);
  const originalCash=(await pg.query("select local_id,data from public.v2_records where org_id=$1 and kind='cash' and data->>'ref'=$2",[ids.mainShop,employee.advances[0].id])).rows[0];
  const reusedId='reused-cash-attempt';
  await assert.rejects(applyBatch(pg,ids.accountant,ids.mainShop,batch([
    entry('cash',originalCash.local_id,{...originalCash.data,ref:reusedId,employeePayment:{employee:'employee',id:reusedId,kind:'advance',amount:200}},originalCash.data),
    entry('employees','employee',{...employee,advances:[...employee.advances,{id:reusedId,date:'2026-11-01',branch:'main',acct:'bank',amount:200}]},employee)
  ])),/SNS_POSTED_INVOICE_IMMUTABLE/);

  await reject({...employee,advances:[...employee.advances,{id:'orphan',date:'2026-11-01',amount:10,branch:'main',acct:'bank'}]},/SNS_STAFF_CASH_REQUIRED/);
  const oldUnlinked={id:'old-unlinked-cash',date:'2026-11-01',branch:'main',acct:'bank',type:'out',amount:10,ref:'old-unlinked-ref',employeePayment:{employee:'employee',id:'old-unlinked-ref',kind:'advance',amount:10}};
  await pg.query("insert into public.v2_records(org_id,kind,local_id,data) values($1,'cash',$2,$3)",[ids.mainShop,oldUnlinked.id,JSON.stringify(oldUnlinked)]);
  try{await assert.rejects(applyBatch(pg,ids.accountant,ids.mainShop,batch([
    entry('employees','employee',{...employee,advances:[...employee.advances,{id:'old-unlinked-ref',date:'2026-11-01',branch:'main',acct:'bank',amount:10}]},employee),
    entry('audit','unlinked-audit',{id:'unlinked-audit',actorId:ids.accountant,branch:'main',staffFinance:{id:'old-unlinked-ref',employee:'employee'}})
  ])),/SNS_STAFF_CASH_REQUIRED/);}finally{await pg.query("delete from public.v2_records where org_id=$1 and kind='cash' and local_id=$2",[ids.mainShop,oldUnlinked.id]);}
  await reject({...employee,advRepays:[...employee.advRepays,{id:'too-much',date:'2026-11-01',amount:1,branch:'main',acct:'bank'}]},/SNS_STAFF_ADVANCE_BALANCE/);
  await assert.rejects(applyBatch(pg,ids.accountant,ids.mainShop,batch([entry('employees','new-employee',{id:'new-employee',salary:100})])),/SNS_STAFF_FINANCE_ONLY/);
  const row=(await pg.query("select id from public.v2_records where org_id=$1 and kind='employees'",[ids.mainShop])).rows[0];
  await assert.rejects(applyBatch(pg,ids.accountant,ids.mainShop,batch([],[{kind:'employees',id:row.id,base:employee}])),/SNS_SYNC_FORBIDDEN/);
  for(const actor of [ids.cashier,ids.stockkeeper,ids.otherOwner])await assert.rejects(applyBatch(pg,actor,ids.mainShop,batch([entry('employees','employee',{...employee,salary:9000},employee)])),/SNS_SYNC_FORBIDDEN/);
  assert.equal((await pg.query("select has_function_privilege('anon','public.sns_can_post_staff_finance(uuid)','EXECUTE') as allowed")).rows[0].allowed,false);
  await accountant.hydrateFromDatabase();assert.equal(accountant.evalJs('db.employees[0].payments.length'),1);
  assert.deepEqual((await pg.query("select data from public.v2_records where org_id=$1 and kind='employees'",[ids.mainShop])).rows[0].data,employee);
  console.log('PASS accountant personal edits, employee creation/deletion, history rewriting, missing cash and over-repayment rejected; cashier/stockkeeper/other org rejected; reload preserved one payroll');
  const recordCount=(await pg.query('select count(*)::int as count from public.v2_records')).rows[0].count;
  await pg.exec(await fs.readFile('supabase/sns-r72-staff-finance-rollback.sql','utf8'));
  assert.equal((await pg.query('select count(*)::int as count from public.v2_records')).rows[0].count,recordCount);
  await assert.rejects(applyBatch(pg,ids.accountant,ids.mainShop,batch([entry('employees','employee',{...employee,salary:9000},employee)])),/SNS_SYNC_FORBIDDEN/);
  await pg.exec(sql);
  await require('./assert-database-restore')(pg,['v2_records','v2_settings','sns_r72_migration_state']);
  console.log('PASS permission rollback preserves every recorded document; accountant access closes and can be reinstalled');

 }finally{owner?.close();accountant?.close();await pg.close();}
})().catch(error=>{console.error(error.stack||error);if(error.where)console.error(error.where);process.exitCode=1});
