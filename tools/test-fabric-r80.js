// r80: stock added without an invoice, unplaced stock and bulk fabric entry must be accepted by the r75 server guards.
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const plain=v=>JSON.parse(JSON.stringify(v));
(async()=>{const pg=await createAccountingDatabase();let owner;try{
 for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
 await pg.exec(await fs.readFile('tools/fixtures/stock-reservations.sql.reference','utf8'));
 owner=createShopApp(pg,ids.owner,'manager');owner.day('2026-12-10');
 // Legacy data written before r75: one item with stock not assigned to any warehouse.
 owner.call(()=>{snsSetActivity('upholstery');db.branches=[{id:'main',name:'المحل'},{id:'home',name:'مخزن البيت'}];
  db.products=[{id:'old',name:'قطيفة',cat:'أقمشة',unit:'متر',qty:5,bq:{main:5},cost:40,price:90,upholstery:{kind:'fabric',roll:'R1'}},
   {id:'stuck',name:'شانيليا',cat:'أقمشة',unit:'متر',qty:7,bq:{},cost:30,price:70,upholstery:{kind:'fabric',roll:'R2'}}];_rebuildProdIdx();});
 await owner.sync();
 await pg.exec(await fs.readFile('supabase/sns-r75-stock-integrity.sql','utf8'));
 const server=async()=>plain(Object.fromEntries((await pg.query("select local_id,data from public.v2_records where org_id=$1 and kind='products'",[ids.mainShop])).rows.map(r=>[r.local_id,[r.data.qty,r.data.bq]])));
 const pending=()=>owner.evalJs('!!V2_PENDING_BATCH||!!snsReadOutbox()');
 owner.online(true);
 // 1) place the unassigned stock on the home warehouse
 owner.call(()=>{snsShowOwnerStock(findProduct('stuck'));const box=document.querySelector('[data-stuck-stock]');box.querySelector('select').value='home';snsAssignStuckStock(box.querySelector('button'));});
 await owner.sync();assert.equal(pending(),false);
 // 2) add existing goods to the home warehouse without an invoice
 owner.call(()=>{snsShowOwnerStock(findProduct('old'));const form=document.querySelector('form[data-add-stock]');form.elements.warehouse.value='home';form.elements.qty.value='12.5';snsSaveAddStock(form);});
 await owner.sync();assert.equal(pending(),false);
 // 3) bulk entry: one new roll and one existing item
 owner.call(()=>{confirmBox=async()=>true;snsBulkStock();document.getElementById('snsBulkWarehouse').value='home';
  const row=document.querySelector('.sns-bulk-new');const set=(k,v)=>row.querySelector(`[data-f="${k}"]`).value=v;set('name','كتان');set('qty','30');set('cost','50');set('price','85');
  document.querySelector('tr[data-bulk="stuck"] input').value='3';});
 await owner.evalJs('snsSaveBulkStock()');await owner.sync();assert.equal(pending(),false);
 const newId=owner.evalJs("db.products.find(p=>p.name==='كتان').id");
 const stored=await server();
 assert.deepEqual([stored.old,stored.stuck,stored[newId]],[[17.5,{main:5,home:12.5}],[10,{home:10}],[30,{main:0,home:30}]]);
 const report=plain(owner.call(()=>{db.settings.activeBranch='__ALL__';const tb=fatTrialBalance('','');const bal=c=>{const x=tb.rows.find(r=>r.name===snsAccountLabel(c));return (x?.balDebit||0)-(x?.balCredit||0);};
  return {inventory:bal('1400'),opening:bal('3350'),cash:db.cash.length,purchases:db.purchases.length,balanced:tb.balanced};}));
 // 12.5*40 + 3*30 + 30*50 = 2090 posted as opening stock; nothing touches cash or suppliers.
 assert.deepEqual(report,{inventory:2090,opening:-2090,cash:0,purchases:0,balanced:true});
 assert.deepEqual(owner.errors,[]);
 console.log('PASS r75 server accepted unplaced-stock assignment, add-existing-stock 12.5m and bulk roll entry; bq sums match qty; opening value 2090 balanced; no cash or purchase');
}finally{owner?.close();await pg.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
