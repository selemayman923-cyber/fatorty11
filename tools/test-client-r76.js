const assert=require('node:assert/strict'),fs=require('node:fs/promises'),{randomUUID}=require('node:crypto');
const {ids,createAccountingDatabase,applyBatch}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const entry=(kind,data,base=null)=>({kind,local_id:data.id,data,base});const batch=upserts=>({p_batch:randomUUID(),p_upserts:upserts,p_deletes:[],p_settings:null,p_settings_base:null});
(async()=>{const pg=await createAccountingDatabase();let owner;try{
 await pg.exec(await fs.readFile('tools/fixtures/stock-reservations.sql.reference','utf8'));
 for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql','sns-r75-stock-integrity.sql','sns-r76-supplier-finance.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
 const publicBefore=(await pg.query("select pg_get_functiondef('public.sns_apply_changes_checked(uuid,jsonb,jsonb,jsonb,jsonb,uuid)'::regprocedure) as def")).rows[0].def;
 await pg.exec(await fs.readFile('supabase/sns-r76-supplier-finance.sql','utf8'));
 assert.equal((await pg.query("select pg_get_functiondef('public.sns_apply_changes_checked(uuid,jsonb,jsonb,jsonb,jsonb,uuid)'::regprocedure) as def")).rows[0].def,publicBefore);
 owner=createShopApp(pg,ids.owner,'manager');owner.day('2026-11-01');owner.call(()=>{db.branches=[{id:'main',name:'الأساسي'},{id:'home',name:'البيت'}];db.products=[{id:'p',sku:'P76',name:'صنف',unit:'قطعة',qty:0,bq:{main:0,home:0},cost:0,price:120}];db.suppliers=[{id:'s',name:'مورد',balance:0},{id:'advance',name:'مورد مقدم',balance:0}];_rebuildProdIdx();});await owner.sync();
 owner.call(()=>{invoiceForm('purchase',null,'s');invLines=[{pid:'p',qty:5,price:100}];renderInvLines();calcInv();saveInvoice();});await owner.sync();
 const invoiceId=owner.evalJs('db.purchases[0].id');assert.equal(owner.evalJs('cashBalance()'),-500);
 owner.call(()=>{db.settings.lockBefore='2026-11-30';});await owner.sync();owner.day('2026-12-01');owner.online(true);
 await owner.call(id=>snsSupplierFinance('invoicePaymentCorrection','s',id),invoiceId);
 owner.call(()=>{const f=document.querySelector('[data-supplier-finance]');f.elements.amount.value='500';f.elements.reason.value='تصحيح تسجيل نقدي بالخطأ';});await owner.evalJs("snsSaveSupplierFinance(document.querySelector('[data-supplier-finance]'))");await owner.sync();
 assert.equal(owner.evalJs('db.products[0].qty'),5);assert.equal(owner.evalJs('db.products[0].cost'),100);assert.equal(owner.evalJs('db.suppliers[0].balance'),500);assert.equal(owner.evalJs('db.purchases[0].paidAmount'),0);assert.equal(owner.evalJs('db.purchases[0].dueAmount'),500);assert.equal(owner.evalJs('db.purchases[0].date'),'2026-11-01');assert.equal(owner.evalJs('cashBalance()'),0);assert.equal(owner.evalJs("fatCashFlow('','').net"),0);assert.equal(owner.evalJs("fatTrialBalance('','').balanced"),true);
 assert.equal(owner.evalJs('db.stockMoves.length'),1);console.log('PASS closed-November cash purchase500 corrected on Dec1 to credit: original date/posting retained, stock5 at100 unchanged, cash0, supplier500, balanced');
 for(const [action,amount] of [['advance',100],['advanceRefund',40]]){owner.call(({action})=>snsSupplierFinance(action,'advance'),{action});owner.call(amount=>{const f=document.querySelector('[data-supplier-finance]');f.elements.amount.value=String(amount);f.elements.reason.value='تجربة حركة مورد';},amount);await owner.evalJs("snsSaveSupplierFinance(document.querySelector('[data-supplier-finance]'))");await owner.sync();}
 assert.equal(owner.evalJs("findSupplier('advance').balance"),-60);assert.equal(owner.evalJs('cashBalance()'),-60);assert.equal(owner.evalJs("fatCashFlow('','').net"),-60);assert.equal(owner.evalJs("snsPartyStatementRows('supplier',findSupplier('advance')).reduce((sum,row)=>sum+row.credit-row.debit,0)"),-60);assert.equal(owner.evalJs("fatTrialBalance('','').balanced"),true);
 console.log('PASS dated advance100/refund40: supplier advance60, cash-60, statement and ledger reconcile');
 const read=async(kind,id)=>(await pg.query('select data from public.v2_records where org_id=$1 and kind=$2 and local_id=$3',[ids.mainShop,kind,id])).rows[0].data;
 {const advance=owner.call(()=>db.cash.find(row=>row.supplierFinance?.action==='advance'));assert.ok(advance.voucherNo>0);assert.equal(advance.voucherBalanceBefore,0);assert.equal(advance.voucherBalanceAfter,-100);
  const stored=(await pg.query("select data from public.v2_records where org_id=$1 and kind='cash' and data#>>'{supplierFinance,action}'='advance'",[ids.mainShop])).rows[0].data;assert.equal(stored.voucherNo,advance.voucherNo);
  assert.equal(owner.evalJs("db.cash.find(row=>row.supplierFinance?.action==='advanceRefund').voucherNo"),undefined);
  console.log('PASS r93 supplier advance carries payment voucher #'+advance.voucherNo+' through the r76 server guard; refund has none');}
 const party=await read('suppliers','advance'),move=owner.call(()=>db.cash.find(row=>row.supplierFinance?.action==='advanceRefund'));
 const forged={...JSON.parse(JSON.stringify(move)),id:'forged76',amount:70,supplierFinance:{...JSON.parse(JSON.stringify(move.supplierFinance)),beforeBalance:-60,afterBalance:10},postingLines:[{code:'1100',debit:70,credit:0},{code:'2100',debit:0,credit:70}]};
 const req=batch([entry('suppliers',{...party,balance:10},party),entry('cash',forged)]);
 await assert.rejects(applyBatch(pg,ids.owner,ids.mainShop,req),/SNS_SUPPLIER_FINANCE_EXCEEDS_ADVANCE/);
 for(const actor of [ids.cashier,ids.accountant,ids.stockkeeper,ids.otherOwner])await assert.rejects(applyBatch(pg,actor,ids.mainShop,{...req,p_batch:randomUUID()}),/FORBIDDEN|OWNER_REQUIRED|BALANCE_MOVEMENT_REQUIRED/);
 const noAudit={...forged,id:'noaudit',amount:10,supplierFinance:{...forged.supplierFinance,afterBalance:-50},postingLines:[{code:'1100',debit:10,credit:0},{code:'2100',debit:0,credit:10}]};
 await assert.rejects(applyBatch(pg,ids.owner,ids.mainShop,batch([entry('suppliers',{...party,balance:-50},party),entry('cash',noAudit)])),/SNS_SUPPLIER_FINANCE_AUDIT_REQUIRED/);
 const permissions=(await pg.query("select has_function_privilege('anon','public.sns_supplier_finance_ready()','EXECUTE') as anon,has_function_privilege('authenticated','public.sns_apply_changes_checked_base_r28(uuid,jsonb,jsonb,jsonb,jsonb,uuid)','EXECUTE') as internal")).rows[0];assert.equal(permissions.anon,false);assert.equal(permissions.internal,false);
 await owner.hydrateFromDatabase();assert.equal(owner.evalJs('db.purchases[0].dueAmount'),500);assert.equal(owner.evalJs("findSupplier('advance').balance"),-60);
 console.log('PASS reload, owner-only API, over-refund and missing-audit rejection; r72/public balance wrapper and internal execution protection retained');
 owner.call(()=>{promptBox=async()=>100;fatAskAccount=async()=> 'cash';});await owner.call(id=>collectInvoice('purchase',id),invoiceId);await owner.sync();
 assert.equal(owner.evalJs('db.purchases[0].dueAmount'),400);assert.equal(owner.evalJs('db.suppliers[0].balance'),400);assert.equal(owner.evalJs('cashBalance()'),-160);assert.equal(owner.evalJs("fatCashFlow('','').net"),-160);assert.equal(owner.evalJs("fatTrialBalance('','').balanced"),true);assert.equal(owner.evalJs("fatFinStatements('','').netProfit"),0);
 const beforeRetry=(await pg.query("select count(*)::int as n from public.v2_records where org_id=$1 and kind='cash'",[ids.mainShop])).rows[0].n;
 await applyBatch(pg,ids.owner,ids.mainShop,owner.batch());assert.equal((await pg.query("select count(*)::int as n from public.v2_records where org_id=$1 and kind='cash'",[ids.mainShop])).rows[0].n,beforeRetry);
 await assert.rejects(pg.exec(await fs.readFile('supabase/sns-r76-rollback.sql','utf8')),/SNS_R76_ROLLBACK_BLOCKED_NEW_DOCUMENTS/);await pg.exec('rollback');
 console.log('PASS ordinary payment100 after correction leaves payable400, cash/flow-160; exact batch retry posts once; rollback refuses live r76 documents');

 await require('./assert-database-restore')(pg,['v2_records','v2_settings','sns_sync_batches','sns_r72_migration_state','sns_r76_migration_state']);
}finally{owner?.close();await pg.close();}})().catch(e=>{console.error(e.stack||e);if(e.where)console.error(e.where);if(e.position)console.error('POSITION',e.position,String(e.query||'').slice(Math.max(0,+e.position-160),+e.position+160));process.exitCode=1});
