const assert=require('node:assert/strict'),fs=require('node:fs/promises'),{randomUUID}=require('node:crypto');
const {ids,createAccountingDatabase,applyBatch}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const plain=v=>JSON.parse(JSON.stringify(v));const entry=(kind,id,data,base=null)=>({kind,local_id:id,data,base});
const batch=upserts=>({p_batch:randomUUID(),p_upserts:upserts,p_deletes:[],p_settings:null,p_settings_base:null});
(async()=>{const pg=await createAccountingDatabase();let owner;try{
 await pg.exec(await fs.readFile('tools/fixtures/stock-reservations.sql.reference','utf8'));
 for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql','sns-r75-stock-integrity.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
 await pg.exec(await fs.readFile('tools/fixtures/stock-reservations.sql.reference','utf8'));await pg.exec(await fs.readFile('supabase/sns-r75-stock-integrity.sql','utf8'));
 owner=createShopApp(pg,ids.owner,'manager');owner.day('2026-11-01');owner.call(()=>{db.branches=[{id:'main',name:'الأساسي'},{id:'home',name:'البيت'}];db.products=[{id:'p',sku:'P75',name:'قطعة',unit:'قطعة',qty:0,bq:{main:0,home:0},cost:0,price:20}];db.suppliers=[{id:'supplier',name:'مورد',balance:0}];_rebuildProdIdx();});await owner.sync();
 owner.call(()=>{invoiceForm('purchase',null,'supplier');invLines=[{pid:'p',qty:10,price:10,receiptAllocation:{pid:'p',quantities:{main:5,home:5}}}];renderInvLines();calcInv();});owner.setInput('inv_pm','credit');await owner.evalJs('saveInvoice()');await owner.sync();
 owner.online(true);await owner.evalJs('wasteForm()');owner.setInput('w_qty',2);await owner.evalJs('saveWaste()');await owner.sync();
 let report=plain(owner.call(()=>{const tb=fatTrialBalance('','');const balance=code=>{const x=tb.rows.find(r=>r.name===snsAccountLabel(code));return (x?.balDebit||0)-(x?.balCredit||0);};return {qty:db.products[0].qty,bq:db.products[0].bq,inventory:balance('1400'),waste:balance('5290'),due:db.suppliers[0].balance,balanced:tb.balanced};}));
 assert.deepEqual(report,{qty:8,bq:{main:3,home:5},inventory:80,waste:20,due:100,balanced:true});console.log('PASS purchase100, waste2 at10: inventory80, expense20, supplier100, main3/home5, balanced');
 const waste=(await pg.query("select data from public.v2_records where org_id=$1 and kind='waste'",[ids.mainShop])).rows[0].data;
 // An intervening purchase changes the average cost to12; reversal restores20 of value at its original cost.
 owner.day('2026-12-01');owner.call(()=>{invoiceForm('purchase',null,'supplier');invLines=[{pid:'p',qty:2,price:20}];renderInvLines();calcInv();});owner.setInput('inv_pm','credit');await owner.evalJs('saveInvoice()');await owner.sync();
 assert.equal(owner.evalJs('db.products[0].cost'),12);
 owner.call(()=>{db.settings.lockBefore='2026-11-30';});await owner.sync();
 owner.call(()=>{promptBox=async()=> 'عكس هالك بعد مراجعة';});await owner.call(id=>delWaste(id),waste.id);await owner.sync();
 report=plain(owner.call(()=>({qty:db.products[0].qty,cost:db.products[0].cost,bq:db.products[0].bq,value:db.products[0].qty*db.products[0].cost,records:db.waste.length,originalDate:db.waste[0].date,reversalDate:db.waste[1].date,balanced:fatTrialBalance('','').balanced})));
 assert.equal(report.qty,12);assert.ok(Math.abs(report.cost-140/12)<1e-9);assert.ok(Math.abs(report.value-140)<1e-6);assert.equal(report.records,2);assert.equal(report.originalDate,'2026-11-01');assert.equal(report.reversalDate,'2026-12-01');assert.equal(report.balanced,true);
 await owner.call(id=>delWaste(id),waste.id);await owner.sync();assert.equal(owner.evalJs('db.waste.length'),2);
 console.log('PASS old closed-period waste remains original; current reversal restores20 at weighted cost, total inventory140, two records, repeat no-op');
 const source=(await pg.query("select data from public.v2_records where org_id=$1 and kind='products' and local_id='p'",[ids.mainShop])).rows[0].data;
 await assert.rejects(applyBatch(pg,ids.owner,ids.mainShop,batch([entry('products','p',{...source,qty:12,bq:{main:-1,home:13}},source)])),/SNS_STOCK_NEGATIVE_OR_INVALID/);
 await assert.rejects(applyBatch(pg,ids.stockkeeper,ids.mainShop,batch([entry('products','p',{...source,bq:{main:7,home:4}},source)])),/SNS_SYNC_FORBIDDEN|SNS_STOCK_DISTRIBUTION_MISMATCH|SNS_STOCK_FORBIDDEN_BRANCH/);
 await assert.rejects(applyBatch(pg,ids.owner,ids.mainShop,batch([entry('products','p',{...source,bq:{main:7,ghost:5}},source)])),/SNS_STOCK_UNKNOWN_WAREHOUSE/);
 const orphan={...waste,id:'orphan75'};await assert.rejects(applyBatch(pg,ids.stockkeeper,ids.mainShop,batch([entry('waste','orphan75',orphan)])),/SNS_WASTE_PRODUCT_REVIEW|SNS_WASTE_MOVEMENT_REQUIRED|SNS_WASTE_STOCK_MISMATCH/);
 await assert.rejects(applyBatch(pg,ids.owner,ids.mainShop,batch([entry('waste',waste.id,{...waste,qty:99},waste)])),/SNS_SYNC_CONFLICT|SNS_WASTE_HISTORY_IMMUTABLE/);
 const warehouse=(await pg.query("select id,data from public.v2_records where org_id=$1 and kind='branches' and local_id='home'",[ids.mainShop])).rows[0];
 await assert.rejects(applyBatch(pg,ids.owner,ids.mainShop,{...batch([]),p_deletes:[{kind:'branches',id:warehouse.id,base:warehouse.data}]}),/SNS_WAREHOUSE_LINKED/);
 // Selected-lot disposal and reversal execute through the public RPC with real deferred guards.
 owner.call(()=>{db.products.push({id:'lotp',sku:'LOT75',name:'تشغيلة',unit:'قطعة',qty:10,cost:10,price:20,bq:{main:10,home:0},trackBatch:true,batches:[{id:'early',code:'EARLY',branch:'main',qty:3,cost:10,expiry:'2025-01-01'},{id:'chosen',code:'CHOSEN',branch:'main',qty:7,cost:10,expiry:'2025-02-01'}]});_rebuildProdIdx();});await owner.sync();
 owner.call(()=>{confirmBox=async()=>true;});await owner.evalJs("fatBatchWriteOff('lotp','chosen')");await owner.sync();
 assert.deepEqual(plain(owner.evalJs("findProduct('lotp').batches.map(row=>row.qty)")),[3,0]);
 const lotWaste=owner.evalJs("db.waste.find(row=>row.pid==='lotp').id");await owner.call(id=>delWaste(id),lotWaste);await owner.sync();
 assert.deepEqual(plain(owner.evalJs("findProduct('lotp').batches.map(row=>row.qty)")),[3,7]);
 assert.equal(owner.evalJs("findProduct('lotp').qty"),10);
 console.log('PASS public RPC selected-lot waste/reversal restores the same lot; earlier lot unchanged');
 owner.call(()=>{db.products.push({id:'freightp',sku:'FR75',name:'قماش',unit:'قطعة',qty:0,cost:0,price:20,bq:{main:0,home:0}});db.banks.push({id:'bank75',name:'بنك تجربة',accountNo:'',opening:500,openingDate:today()});_rebuildProdIdx();});await owner.sync();
 for(let i=0;i<2;i++){owner.call(()=>{invoiceForm('purchase',null,'supplier');invLines=[{pid:'freightp',qty:10,price:10}];renderInvLines();calcInv();});owner.setInput('inv_pm','credit');await owner.evalJs('saveInvoice()');await owner.sync();}
 owner.evalJs('fatLandedCostModal(db.purchases.at(-1).id)');owner.setInput('lc_amt',20);owner.setInput('lc_acct','bank75');owner.evalJs('fatLandedCostApply(db.purchases.at(-1).id)');await owner.sync();
 assert.equal(owner.evalJs("findProduct('freightp').cost"),11);assert.equal(owner.evalJs("bankBalance('bank75')"),480);
 assert.equal(owner.evalJs("db.cash.filter(row=>row.cashPurpose==='landedCost').length"),1);assert.equal(owner.evalJs("fatTrialBalance('','').balanced"),true);
 console.log('PASS public checked sync freight20: stock20 at11, bank480, one cash posting, balanced');
 await assert.rejects(pg.exec(await fs.readFile('supabase/sns-r75-rollback.sql','utf8')),/SNS_R75_ROLLBACK_BLOCKED_NEW_DOCUMENTS/);await pg.exec('rollback');
 const preflight=(await pg.query(await fs.readFile('supabase/sns-r75-preflight.sql','utf8'))).rows[0];
 for(const key of ['checked_sync','period_guard','reservation_guard','r75_ready','stock_boundary','warehouse_guard','waste_guards','authenticated_ready'])assert.equal(preflight[key],true,key);
 assert.equal(preflight.anonymous_ready,false);assert.equal(preflight.internal_base_exposed,false);
 console.log('PASS read-only preflight matches grants/guards; rollback refuses new financial documents');
 for(const actor of [ids.cashier,ids.accountant])await assert.rejects(applyBatch(pg,actor,ids.mainShop,batch([entry('waste','blocked75',{...waste,id:'blocked75'})])),/SNS_SYNC_FORBIDDEN|SNS_WASTE_FORBIDDEN/);
 const keeper=createShopApp(pg,ids.stockkeeper,'stockkeeper');try{
  await keeper.hydrateFromDatabase();keeper.day('2026-12-01');keeper.online(true);await keeper.evalJs('wasteForm()');keeper.setInput('w_prod','p');keeper.setInput('w_qty',1);await keeper.evalJs('saveWaste()');await keeper.sync();
  assert.equal(keeper.evalJs("db.waste.filter(row=>row.pid==='p').length"),3);
  const keeperWaste=keeper.evalJs("db.waste.filter(row=>row.pid==='p').at(-1).id");await keeper.call(id=>delWaste(id),keeperWaste);await keeper.sync();assert.equal(keeper.evalJs("db.waste.filter(row=>row.pid==='p').length"),3);
 }catch(error){console.error('Keeper pending kinds',keeper.batch()?.p_upserts?.map(row=>row.kind));throw error;}finally{keeper.close();}
 console.log('PASS stockkeeper posts an authorized waste; cashier/accountant API reject it; stockkeeper cannot reverse');
 const permissions=(await pg.query("select has_function_privilege('anon','public.sns_stock_events_ready()','EXECUTE') as anon,has_function_privilege('authenticated','public.sns_apply_changes_checked_base_r28(uuid,jsonb,jsonb,jsonb,jsonb,uuid)','EXECUTE') as inner")).rows[0];assert.equal(permissions.anon,false);assert.equal(permissions.inner,false);
 await require('./assert-database-restore')(pg,['v2_records','v2_settings','sns_sync_batches','sns_r72_migration_state']);
 console.log('PASS negative/unknown/mismatched stock, orphan waste, historic rewrite and linked-warehouse delete rejected; r28/r72 retained; separate restore matched');
}finally{owner?.close();await pg.close();}})().catch(e=>{console.error(e.stack||e);if(e.where)console.error(e.where);process.exitCode=1});
