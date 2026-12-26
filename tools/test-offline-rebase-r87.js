// r87: جهازين باعوا من نفس التوب وهما مش متزامنين (أوفلاين أو في نفس اللحظة).
// قبل كده التاني كان بيترفض بـ«تعارض» ويضطر يمسح بيعه ويعيده بإيده.
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const plain=v=>JSON.parse(JSON.stringify(v));
async function scenario(stock,cashierCm,ownerCm,credit){
  const pg=await createAccountingDatabase();const apps=[];
  try{
    for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
    await pg.exec(await fs.readFile('tools/fixtures/stock-reservations.sql.reference','utf8'));
    await pg.exec(await fs.readFile('supabase/sns-r75-stock-integrity.sql','utf8'));
    const owner=createShopApp(pg,ids.owner,'manager');apps.push(owner);owner.day('2026-12-17');owner.online(true);
    owner.call(stock=>{snsSetActivity('upholstery');db.branches=[{id:'main',name:'المحل'},{id:'home',name:'مخزن البيت'}];
      db.products=[{id:'roll',name:'قطيفة',cat:'أقمشة',unit:'متر',qty:stock,bq:{main:stock,home:0},cost:80,price:140,upholstery:{kind:'fabric',roll:'R1'}}];
      db.customers=[{id:'w1',name:'ورشة الأمل',phone:'01100000000',balance:0}];_rebuildProdIdx();_rebuildCustIdx();db.settings.activeBranch='main';},stock);
    await owner.sync();
    const cashier=createShopApp(pg,ids.cashier,'cashier');apps.push(cashier);cashier.day('2026-12-17');cashier.online(true);await cashier.hydrateFromDatabase();
    cashier.call(()=>{snsSetActivity('upholstery');window._fatMyBranch='main';db.settings.activeBranch='main';});
    const sell=(app,cm)=>app.call(([cm,credit])=>{go('pos');posTap('roll');const m=document.getElementById('up_pick_mode');m.value='fabric_cm';m.dispatchEvent(new Event('change',{bubbles:true}));
      const a=document.getElementById('up_pick_amount');a.value=String(cm);a.dispatchEvent(new Event('input',{bubbles:true}));document.getElementById('up_pick_add').click();
      if(credit){document.getElementById('posCustomer').value='w1';document.getElementById('posPay').value='credit';}
      posCheckout();closeModal();},[cm,credit]);
    cashier.online(false);owner.online(false);
    sell(cashier,cashierCm);sell(owner,ownerCm);
    cashier.online(true);owner.online(true);
    await cashier.sync();
    let ownerError=null;
    try{await owner.evalJs('syncV2()');}catch(error){ownerError=error.message;}
    const product=plain((await pg.query("select data from public.v2_records where kind='products' and local_id='roll'")).rows[0].data);
    const sales=(await pg.query("select data from public.v2_records where kind='sales' order by (data->>'no')::int")).rows.map(row=>plain(row.data));
    const customer=plain((await pg.query("select data from public.v2_records where kind='customers' and local_id='w1'")).rows[0].data);
    const moves=(await pg.query("select data from public.v2_records where kind='stockMoves' order by id")).rows.map(row=>plain(row.data));
    const cash=(await pg.query("select data from public.v2_records where kind='cash' order by id")).rows.map(row=>plain(row.data));
    const local=plain(owner.call(()=>({qty:findProduct('roll').qty,bq:findProduct('roll').bq,outbox:snsReadOutbox(),conflict:V2_CONFLICT_ORG===CURRENT_ORG})));
    for(const app of apps)assert.deepEqual(app.errors,[]);
    return {ownerError,product,sales,customer,moves,cash,local};
  }finally{for(const app of apps)app.close();await pg.close();}
}
(async()=>{
  // 1) الرصيد يكفي الاتنين: البيعتين يتقبلوا، والرصيد = 10 − 4 − 3
  let r=await scenario(10,400,300,false);
  assert.equal(r.ownerError,null);
  assert.deepEqual([r.product.qty,r.product.bq.main],[3,3]);
  assert.deepEqual(r.sales.map(sale=>[sale.no,sale.total,sale.offlineNo||null]),[[1,560,null],[2,420,1]]);
  assert.deepEqual(r.moves.map(move=>[move.delta,move.balance,move.note]).sort((a,b)=>a[2].localeCompare(b[2])),[[-4,6,'بيع #1'],[-3,3,'بيع #2']]);
  assert.deepEqual(r.cash.map(row=>[row.amount,row.note]).sort((a,b)=>a[1].localeCompare(b[1])),[[560,'POS #1'],[420,'POS #2']]);
  assert.deepEqual([r.local.qty,r.local.outbox,r.local.conflict],[3,null,false]);
  // 2) الاتنين باعوا آجل لنفس الورشة: المديونية تتجمع
  r=await scenario(10,200,100,true);
  assert.equal(r.ownerError,null);
  assert.equal(r.customer.balance,420);
  // 3) الرصيد مايكفيش (5 متر و4+3): ده بيع أكتر من الموجود فعلًا، فيفضل تعارض للمراجعة ومحدش يتخصم بالسالب
  r=await scenario(5,400,300,false);
  assert.equal(r.ownerError,'SNS_SYNC_CONFLICT');
  assert.deepEqual([r.product.qty,r.sales.length,r.local.qty],[1,1,2]);
  console.log('PASS two devices selling the same roll out of sync: both sales kept (stock 10→3, second invoice renumbered #1→#2 with offlineNo), credit balances add up, and a real oversell (5 m vs 4+3) still stops for review');
})().catch(e=>{console.error(e);process.exitCode=1;});
