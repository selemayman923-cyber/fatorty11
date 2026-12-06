const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const plain=x=>JSON.parse(JSON.stringify(x));
(async()=>{const pg=await createAccountingDatabase();let app,reload;try{
 for(const name of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql'])await pg.exec(await fs.readFile('supabase/'+name,'utf8'));
 app=createShopApp(pg,ids.owner,'manager');app.day('2025-01-01');app.call(()=>{
 db.branches=[{id:'main',name:'الأساسي'},{id:'home',name:'البيت'}];db.products=[{id:'p',name:'قطعة اختبار',sku:'P73',unit:'قطعة',qty:0,bq:{main:0,home:0},price:150,cost:0}];db.suppliers=[{id:'s',name:'مورد',balance:0}];_rebuildProdIdx();
 });await app.sync();
 app.call(()=>{invoiceForm('purchase',null,'s');invLines=[{pid:'p',qty:5,price:100,receiptAllocation:{pid:'p',quantities:{main:'3',home:'2'}}}];renderInvLines();calcInv();});app.setInput('inv_pm','credit');app.evalJs('saveInvoice()');await app.sync();
 const state=()=>plain(app.call(()=>({qty:db.products[0].qty,bq:db.products[0].bq,cost:db.products[0].cost,due:db.suppliers[0].balance,moves:db.stockMoves.length,documents:db.purchases.length,balanced:fatTrialBalance('','').balanced})));
 assert.deepEqual(state(),{qty:5,bq:{main:3,home:2},cost:100,due:500,moves:2,documents:1,balanced:true});
 app.day('2026-02-05');app.online(true);app.call(()=>snsEditPurchase(db.purchases[0].id));app.setInput('snsPurchaseCorrectionReason','تصحيح سعر قديم');app.call(()=>{invLines[0].price=120;renderInvLines();calcInv();saveInvoice();});await app.sync();
 assert.deepEqual(state(),{qty:5,bq:{main:3,home:2},cost:120,due:600,moves:2,documents:2,balanced:true});
 reload=createShopApp(pg,ids.owner,'manager');reload.day('2026-02-05');reload.online(true);await reload.hydrateFromDatabase();
 assert.deepEqual(plain(reload.call(()=>({qty:db.products[0].qty,bq:db.products[0].bq,cost:db.products[0].cost,due:db.suppliers[0].balance,documents:db.purchases.length}))),{qty:5,bq:{main:3,home:2},cost:120,due:600,documents:2});
 reload.call(()=>{fatTransferModal('p');_tfRows=[{pid:'p',qty:1}];fatTfRender();fatTfConfirm();fatTfConfirm();});await reload.sync();
 assert.deepEqual(plain(reload.call(()=>({qty:db.products[0].qty,bq:db.products[0].bq,value:db.products[0].qty*db.products[0].cost,due:db.suppliers[0].balance,transfers:db.transfers.length,balanced:fatTrialBalance('','').balanced}))),{qty:5,bq:{main:2,home:3},value:600,due:600,transfers:1,balanced:true});
 reload.call(()=>snsAddWarehouse());reload.setInput('b_name','مخزن إضافي');reload.evalJs("saveBranch('')");await reload.sync();
 assert.equal(reload.evalJs("db.branches.some(b=>b.name==='مخزن إضافي')"),true);
 assert.equal((await pg.query("select count(*)::int as count from public.v2_records where org_id=$1 and kind='branches' and data->>'name'='مخزن إضافي'",[ids.mainShop])).rows[0].count,1);
 assert.equal(reload.evalJs('db.products[0].qty*db.products[0].cost'),600);
 await require('./assert-database-restore')(pg,['v2_records','v2_settings']);
 console.log('PASS PostgreSQL: purchase 5 split 3/2; stock/payable 500; correction after 400 days 600 without new receipt; second session reload preserved balances; transfer 1 gives 2/3, total 5, value/payable 600; one transfer; trial balance balanced; new empty warehouse persisted once without stock change; separate database restore matched.');
}finally{app?.close();reload?.close();await pg.close();}})().catch(e=>{console.error(e.stack||e);process.exitCode=1});
