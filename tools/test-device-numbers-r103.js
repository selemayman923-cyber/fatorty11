// r103: أرقام فواتير منفصلة لكل جهاز (قرار صاحب المحل). جهازين باعوا وهما مش متزامنين:
// الرقم الداخلي بيتظبط زي r87، لكن الرقم المطبوع (A-1 وB-1) مابيتغيّرش، والعدّادات بتتجمع على الخادم.
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const plain=v=>JSON.parse(JSON.stringify(v));
(async()=>{
  const pg=await createAccountingDatabase();const apps=[];
  try{
    for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
    await pg.exec(await fs.readFile('tools/fixtures/stock-reservations.sql.reference','utf8'));
    await pg.exec(await fs.readFile('supabase/sns-r75-stock-integrity.sql','utf8'));
    const owner=createShopApp(pg,ids.owner,'manager');apps.push(owner);owner.day('2026-12-19');owner.online(true);
    owner.call(()=>{snsSetActivity('upholstery');db.branches=[{id:'main',name:'الفرع الرئيسي'},{id:'home',name:'مخزن البيت'}];
      db.products=[{id:'z',name:'سوستة',cat:'إكسسوارات',unit:'قطعة',qty:50,bq:{main:50,home:0},cost:8,price:15}];
      db.settings.deviceNumbering=true;db.settings.activeBranch='main';_rebuildProdIdx();localStorage.setItem('sns_device_code','A');});
    await owner.sync();
    const cashier=createShopApp(pg,ids.cashier,'cashier');apps.push(cashier);cashier.day('2026-12-19');cashier.online(true);await cashier.hydrateFromDatabase();
    cashier.call(()=>{snsSetActivity('upholstery');window._fatMyBranch='main';db.settings.activeBranch='main';snsSetDeviceCode('b');});
    await cashier.sync();
    const sell=app=>app.call(()=>{go('pos');addToCart('z');posCheckout();closeModal();const s=db.sales.at(-1);return [s.no,s.devNo,invNo(s)];});
    cashier.online(false);owner.online(false);
    const first=[plain(sell(cashier)),plain(sell(owner))];
    assert.deepEqual(first,[[1,'B-1','#B-1'],[1,'A-1','#A-1']]);
    cashier.online(true);owner.online(true);
    await cashier.sync();
    let ownerError=null;try{await owner.evalJs('syncV2()');}catch(error){ownerError=error.message;}
    assert.equal(ownerError,null);
    // الجولة التانية بالعكس: المالك يتزامن الأول، فرصيد الكاشير يبقى قديم (قبل r103 الخادم كان بيرفضه بـFORBIDDEN والمزامنة تقف)
    owner.online(false);cashier.online(false);
    const second=[plain(sell(owner)),plain(sell(cashier))];
    owner.online(true);cashier.online(true);
    await owner.evalJs('syncV2()');
    let cashierError=null;try{await cashier.evalJs('syncV2()');}catch(error){cashierError=error.message;}
    assert.equal(cashierError,null);
    const sales=(await pg.query("select data from public.v2_records where kind='sales' order by (data->>'no')::int")).rows.map(row=>plain(row.data));
    const settings=plain((await pg.query("select data from public.v2_settings")).rows[0].data);
    assert.deepEqual(sales.map(s=>[s.no,s.devNo,s.offlineNo||null]),[[1,'B-1',null],[2,'A-1',1],[3,'A-2',null],[4,'B-2',2]]);
    assert.deepEqual(second.map(r=>r[1]),['A-2','B-2']);
    assert.deepEqual([settings.seq.devSale_A,settings.seq.devSale_B],[2,2]);
    const product=plain((await pg.query("select data from public.v2_records where kind='products' and local_id='z'")).rows[0].data);
    assert.deepEqual([product.qty,product.bq.main],[46,46]);
    const toasts=owner.call(()=>document.getElementById('toast')?.textContent||'');
    assert.doesNotMatch(String(toasts),/اتغير رقمها/);
    for(const app of apps)assert.deepEqual(app.errors,[]);
    console.log('PASS per-device invoice numbers: two devices sold offline as A-1 and B-1, the internal number was rebased (#1→#2) but the printed A-1 stayed; then the owner synced first and the cashier with a stale stock balance was rebased instead of stuck on SNS_SYNC_FORBIDDEN (B-2 kept), server counters devSale_A=2 devSale_B=2, stock 50→46, no renumber warning');
  }finally{for(const app of apps)app.close();await pg.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
