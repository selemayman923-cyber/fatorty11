// r135 (المرحلة 3، بند 3 — بضاعة المورد وصلت ناقصة أو وزنها أقل؛ صاحب المحل قال «شوف الصح»):
// زرار «وصلت ناقصة / فرق وزن» على فاتورة الشراء: تكتب اللي وصل فعلاً، والفرق بيتسجل مرتجع شراء من نفس الفاتورة بسبب «فرق وزن/نقص من المورد».
// حساب المورد بيقل، والمخزن بيبقى على اللي وصل، والفاتورة الموزعة بتختار المخزن. على الخادم من المالك والمحاسب.
const assert=require('node:assert/strict'),fs=require('node:fs/promises');const plain=v=>JSON.parse(JSON.stringify(v));const r2=v=>Math.round(v*100)/100+0;
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
(async()=>{const pg=await createAccountingDatabase();const apps=[];try{
  for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  await pg.exec(await fs.readFile('tools/fixtures/stock-reservations.sql.reference','utf8'));
  for(const f of ['sns-r75-stock-integrity.sql','sns-r76-supplier-finance.sql','sns-r117-cairo-date.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  const day=(await pg.query('select current_date::text d')).rows[0].d;
  const A=createShopApp(pg,ids.owner,'manager');apps.push(A);A.day(day);A.online(true);
  A.call(()=>{snsSetActivity('upholstery');db.branches=[{id:'main',name:'الرئيسي'},{id:'home',name:'مخزن البيت'}];db.settings.activeBranch='main';
    db.products=[{id:'gl',name:'غرا',unit:'كيلو',qty:0,bq:{main:0,home:0},cost:40,price:70,allowFraction:true},{id:'fm',name:'فوم أصفر',unit:'لوح',qty:0,bq:{main:0,home:0},cost:120,price:150}];
    db.suppliers=[{id:'s',name:'مصنع المحلة',phone:'01200000001',balance:0}];
    db.cash=[{id:'open',type:'in',amount:5000,note:'رصيد أول',date:today(),acct:'cash'}];_rebuildProdIdx();window.confirmBox=async()=>true;});
  await A.sync();
  const settle=async(app=A)=>{await app.evalJs('snsWaitForSync(CURRENT_ORG)');await app.sync();};
  const buy=async(app,lines)=>{app.call(lines=>{invoiceForm('purchase',null,'s');invLines=lines;renderInvLines();calcInv();const pm=document.getElementById('inv_pm');pm.value='credit';pm.dispatchEvent(new Event('change',{bubbles:true}));},lines);
    await app.evalJs('saveInvoice()');try{app.call(()=>closeModal());}catch(_){}await settle(app);return app.call(()=>db.purchases.at(-1).id);};
  const shortage=async(app,id,arrived,wh)=>{
    const shown=plain(app.call(([id,arrived,wh])=>{viewInvoice('purchase',id);const b=document.querySelector('[data-purchase-shortage]');if(!b)return {button:false};b.click();
      if(wh){const sel=document.querySelector('[data-shortage] select[name=wh]');sel.value=wh;sel.dispatchEvent(new Event('change',{bubbles:true}));}
      const f=document.querySelector('[data-shortage]');for(const [i,v] of Object.entries(arrived)){const input=f.querySelector(`[data-line="${i}"]`);input.value=String(v);}
      snsPurchaseShortageNext(f);
      return {button:true,note:document.querySelector('[data-shortage-note]')?.textContent||'',reason:document.getElementById('retReason')?.value,
        totals:document.getElementById('retTotals')?.textContent.replace(/\s+/g,' ')||'',filled:retLines.map(l=>l.ret||0)};},[id,arrived,wh]));
    const n=app.call(()=>db.returns.length);await app.evalJs('saveReturn()');try{app.call(()=>closeModal());}catch(_){}await settle(app);
    return {...shown,saved:app.call(()=>db.returns.length)>n,rec:plain(app.call(()=>db.returns.at(-1)))};};
  const state=async(app=A)=>{const s=plain(app.call(()=>({gl:findProduct('gl').bq,glq:findProduct('gl').qty,fm:findProduct('fm').bq,fmq:findProduct('fm').qty,sup:r2(findSupplier('s').balance),stmt:snsPartyLedgerBalance('supplier',findSupplier('s')),cash:r2(cashBalance()),balanced:fatTrialBalance('','').balanced})));
    const srv=(await pg.query("select data from public.v2_records where org_id=$1 and kind='suppliers' and local_id='s'",[ids.mainShop])).rows[0].data;
    const sp=Object.fromEntries((await pg.query("select local_id,data from public.v2_records where org_id=$1 and kind='products'",[ids.mainShop])).rows.map(r=>[r.local_id,r.data]));
    return {...s,srv:r2(+srv.balance),srvGl:sp.gl.bq,srvFm:sp.fm.bq};};

  // ١) غرا 25 كيلو بـ40، وصل 23.5 كيلو بس
  const p1=await buy(A,[{pid:'gl',qty:25,price:40}]);
  assert.equal((await state()).sup,1000);
  let r=await shortage(A,p1,{0:23.5});
  assert.equal(r.button,true);assert.match(r.note,/الفرق اتحط في خانة «إرجاع»/);assert.equal(r.reason,'فرق وزن/نقص من المورد');assert.deepEqual(r.filled,[1.5]);
  assert.ok(r.saved);assert.equal(r.rec.reason,'فرق وزن/نقص من المورد');assert.equal(r.rec.type,'purchase');assert.equal(r2(r.rec.total),60);
  let st=await state();
  assert.deepEqual([st.glq,st.gl.main,st.sup,st.stmt,st.srv,st.srvGl.main,st.cash,st.balanced],[23.5,23.5,940,940,940,23.5,5000,true],'stock = what arrived; supplier −60; statement and server agree; no cash moves');
  console.log('PASS weight difference: 25 kg invoiced, 23.5 kg arrived → a 1.5 kg supplier return («فرق وزن/نقص من المورد»): stock 23.5, supplier 1000 → 940, server agrees');

  // ٢) فاتورة موزعة على مخزنين: 10 لوح (6 الرئيسي + 4 البيت)، في البيت وصل 3 بس
  const p2=await buy(A,[{pid:'fm',qty:10,price:120,receiptAllocation:{pid:'fm',quantities:{main:'6',home:'4'}}}]);
  assert.deepEqual((await state()).fm,{main:6,home:4});
  r=await shortage(A,p2,{0:3},'home');
  assert.ok(r.saved);assert.equal(r.rec.stockReturnWarehouse,'home');
  st=await state();
  assert.deepEqual([st.fmq,st.fm,st.srvFm,st.sup,st.srv,st.balanced],[9,{main:6,home:3},{main:6,home:3},2020,2020,true]);
  console.log('PASS split receipt: the shortage is taken from the warehouse that received it (home 4 → 3), supplier −120, server agrees');

  // ٣) كله وصل: مفيش مرتجع
  const none=plain(A.call(id=>{viewInvoice('purchase',id);document.querySelector('[data-purchase-shortage]').click();const n=db.returns.length;snsPurchaseShortageNext(document.querySelector('[data-shortage]'));return {n:db.returns.length-n,toast:document.getElementById('toast').textContent};},p1));
  assert.equal(none.n,0);assert.match(none.toast,/مفيش فرق/);A.call(()=>closeModal());
  console.log('PASS nothing short → no return, «مفيش فرق — كله وصل»');

  // ٤) المحاسب على الخادم
  const C=createShopApp(pg,ids.accountant,'accountant');apps.push(C);C.day(day);C.online(true);await C.evalJs('pullV2()');C.call(()=>{window.confirmBox=async()=>true;});
  const p3=await buy(A,[{pid:'gl',qty:10,price:40}]);await C.evalJs('pullV2()');
  r=await shortage(C,p3,{0:9.25});assert.ok(r.saved,'accountant saved it');
  st=await state(C);assert.deepEqual([st.glq,st.sup,st.stmt,st.srv,st.balanced],[32.75,2390,2390,2390,true]);
  console.log('PASS accountant: a 0.75 kg shortage is accepted by the server; stock 32.75, supplier 2420 → 2390');
}finally{for(const a of apps)try{a.close();}catch(_){} await pg.close();}process.exit(0);})().catch(e=>{console.error(e);process.exit(1);});
