// r88: المالك حوّل قماش للمحل من جهازه، والكاشير فاتح الكاشير على جهاز تاني.
// قبل كده الشاشة كانت بتفضل «نفد» لحد ما يقفل ويفتح، لأن السحب التلقائي مابيعيدش رسم الكاشير لو عدد الفواتير ماتغيرش.
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
(async()=>{const pg=await createAccountingDatabase();const apps=[];try{
  for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  await pg.exec(await fs.readFile('tools/fixtures/stock-reservations.sql.reference','utf8'));
  await pg.exec(await fs.readFile('supabase/sns-r75-stock-integrity.sql','utf8'));
  const owner=createShopApp(pg,ids.owner,'manager');apps.push(owner);owner.day('2026-12-18');owner.online(true);
  owner.call(()=>{snsSetActivity('upholstery');db.branches=[{id:'main',name:'المحل'},{id:'home',name:'مخزن البيت'}];
    db.products=[{id:'roll',name:'قطيفة',cat:'أقمشة',unit:'متر',qty:20,bq:{main:0,home:20},cost:80,price:140,upholstery:{kind:'fabric',roll:'R1',color:'كحلي'}}];_rebuildProdIdx();db.settings.activeBranch='main';});
  await owner.sync();
  const cashier=createShopApp(pg,ids.cashier,'cashier');apps.push(cashier);cashier.day('2026-12-18');cashier.online(true);await cashier.hydrateFromDatabase();
  const card=()=>cashier.call(()=>{const el=document.querySelector('#posGrid .pos-card[data-pid="roll"]');return [el.classList.contains('out'),el.querySelector('.sns-pos-availability').textContent.trim()];});
  cashier.call(()=>{snsSetActivity('upholstery');window._fatMyBranch='main';db.settings.activeBranch='main';go('pos');});
  assert.equal(card()[0],true,'starts out of stock in the shop');
  // المالك يحوّل 8 متر للمحل
  owner.call(()=>{go('pos');fatTransferModal('roll',null,null,'home');document.querySelector('#modal input').value='8';
    document.querySelector('#modal input').dispatchEvent(new Event('input',{bubbles:true}));document.getElementById('snsTransferConfirm').click();closeModal();});
  await owner.sync();
  assert.equal(card()[0],true,'the cashier screen has not pulled yet');
  await cashier.evalJs('snsRefreshStockNow()');
  const [out,text]=card();
  assert.equal(out,false,'after refreshing, the card is sellable: '+text);
  assert.match(text,/8/);
  // والبيع بعدها يعدّي والخادم يقبل
  cashier.call(()=>{posTap('roll');const m=document.getElementById('up_pick_mode');m.value='fabric_cm';m.dispatchEvent(new Event('change',{bubbles:true}));
    const a=document.getElementById('up_pick_amount');a.value='300';a.dispatchEvent(new Event('input',{bubbles:true}));document.getElementById('up_pick_add').click();posCheckout();closeModal();});
  await cashier.sync();
  const stored=(await pg.query("select data from public.v2_records where kind='products' and local_id='roll'")).rows[0].data;
  assert.deepEqual([stored.qty,stored.bq.main,stored.bq.home],[17,5,12]);
  for(const app of apps)assert.deepEqual(app.errors,[]);
  console.log('PASS the owner moved 8 m to the shop from another device; the cashier pressed «تحديث الرصيد», the card turned sellable, and the cut synced (shop 8→5, home 20→12)');
}finally{for(const a of apps)a.close();await pg.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
