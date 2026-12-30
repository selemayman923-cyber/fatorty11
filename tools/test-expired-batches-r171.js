// r171 (قرار المالك): البيع بالأقرب انتهاء كان بياخد من التشغيلة المنتهية لو تاريخها هو الأقرب — يعني دوا منتهي بيتباع من غير ما حد ياخد باله.
// دلوقتي: البيع بيخصم من التشغيلات السليمة الأول. لو السليم مش مكفّي: الكاشير بيتمنع، والمالك بياخد تحذير واضح ويقرر.
const assert=require('node:assert/strict');const fs=require('node:fs/promises');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const plain=v=>v===undefined?v:JSON.parse(JSON.stringify(v));const tick=(ms=60)=>new Promise(r=>setTimeout(r,ms));
(async()=>{const pg=await createAccountingDatabase();
  for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  await pg.exec(await fs.readFile('tools/fixtures/stock-reservations.sql.reference','utf8'));
  for(const f of ['sns-r75-stock-integrity.sql','sns-r76-supplier-finance.sql','sns-r117-cairo-date.sql','sns-r82-warehouse-availability.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  const day=(await pg.query('select current_date::text d')).rows[0].d;
  const A=createShopApp(pg,ids.owner,'manager');A.day(day);A.online(true);
  A.call(()=>{window.printThermal=()=>{};snsSetActivity('pharmacy');Object.assign(db.settings,{vat:0,cashierMustShift:false});
    db.products=[{id:'amx',name:'أموكسيسيلين 500',unit:'علبة',qty:8,bq:{main:8},cost:40,price:55,trackBatch:true,
      batches:[{id:'bX',code:'X-01',expiry:'2026-12-01',qty:3,branch:'main',cost:40,received:'2026-06-01'},{id:'bY',code:'Y-02',expiry:'2027-06-30',qty:5,branch:'main',cost:40,received:'2026-11-20'}]}];_rebuildProdIdx();});
  await A.evalJs('snsWaitForSync(CURRENT_ORG)');await A.sync();
  const lots=app=>plain(app.call(()=>findProduct('amx').batches.map(b=>[b.code,b.qty])));
  const sell=(app,q)=>plain(app.call(q=>{go('pos');cart=[{lid:uid(),pid:'amx',qty:q}];renderCart();const p=document.getElementById('posPay');p.value='cash';p.dispatchEvent(new Event('change',{bubbles:true}));
    const n=db.sales.length;posCheckout();try{closeModal();}catch(_){}return db.sales.length>n?JSON.parse(JSON.stringify((db.stockMoves||[]).filter(m=>m.pid==='amx'&&m.delta<0).at(-1)?.batches||null)):'refused: '+(document.getElementById('toast')?.textContent||'');},q));
  // 1) 2 علب: من Y-02 السليمة، المنتهية زي ما هي
  A.call(()=>{window.confirmBox=async()=>{window.__asked=(window.__asked||0)+1;return true;};});
  const s1=sell(A,2);await tick();
  assert.ok(Array.isArray(s1),'sale made: '+s1);assert.deepEqual(s1.map(l=>[l.code,l.qty]),[['Y-02',2]],'taken from the valid lot');
  assert.deepEqual(lots(A).find(l=>l[0]==='X-01'),['X-01',3],'expired lot untouched');assert.equal(A.call(()=>window.__asked||0),0,'no question when the valid lot is enough');
  await A.evalJs('snsWaitForSync(CURRENT_ORG)');await A.sync();
  // 2) الكاشير عايز 4 والسليم 3 بس: يتمنع
  const C=createShopApp(pg,ids.cashier,'cashier');C.day(day);C.online(true);await C.evalJs('pullV2()');C.call(()=>{window.confirmBox=async()=>true;window.printThermal=()=>{};db.settings.cashierMustShift=false;});
  const s2=sell(C,4);assert.match(String(s2),/^refused: .*منتهي/,'cashier blocked: '+s2);
  // الكاشير بالضغط على الصنف: بعد ما السليم يخلص من السلة يتمنع
  const tap=C.call(()=>{go('pos');cart=[{lid:uid(),pid:'amx',qty:3}];renderCart();posTap('amx');return {qty:cart.find(l=>l.pid==='amx')?.qty,toast:document.getElementById('toast')?.textContent||''};});
  assert.equal(tap.qty,3,'tap does not add from the expired lot');assert.match(tap.toast,/منتهي/);
  // الكاشير يقدر يبيع 3 (السليم كله)
  const s3=sell(C,3);assert.deepEqual(plain(s3).map(l=>[l.code,l.qty]),[['Y-02',3]]);
  await C.evalJs('snsWaitForSync(CURRENT_ORG)');await C.sync();await A.evalJs('pullV2()');
  // 3) المالك: السليم خلص — بيسأله، ولو رفض مفيش بيع
  A.call(()=>{window.__asked=0;window.confirmBox=async()=>{window.__asked++;return false;};});
  const s4=sell(A,1);await tick();assert.equal(A.call(()=>window.__asked),1,'owner is asked');assert.match(String(s4),/^refused/,'owner said no: '+s4);
  assert.deepEqual(lots(A).find(l=>l[0]==='X-01'),['X-01',3]);
  // ولو وافق: بيتباع من المنتهي والسجل بيبيّن التشغيلة
  A.call(()=>{window.confirmBox=async()=>true;});A.call(()=>{go('pos');cart=[{lid:uid(),pid:'amx',qty:1}];renderCart();const p=document.getElementById('posPay');p.value='cash';p.dispatchEvent(new Event('change',{bubbles:true}));posCheckout();});
  await tick(120);try{A.call(()=>closeModal());}catch(_){}
  const last=plain(A.call(()=>(db.stockMoves||[]).filter(m=>m.pid==='amx'&&m.delta<0).at(-1)?.batches));assert.deepEqual(last.map(l=>[l.code,l.qty]),[['X-01',1]],'owner override sells from the expired lot, recorded');
  await A.evalJs('snsWaitForSync(CURRENT_ORG)');await A.sync();
  const p=plain(A.call(()=>{const p=findProduct('amx');return {qty:p.qty,lots:p.batches.reduce((t,b)=>t+(+b.qty||0),0),bal:fatTrialBalance('','').balanced};}));
  assert.deepEqual(p,{qty:2,lots:2,bal:true});
  // 4) نشاط من غير تشغيلات مايتأثرش
  assert.equal(A.call(()=>snsBatchExpiredShort({id:'z',name:'z',qty:5}, 3)),0);
  assert.deepEqual([...(A.errors||[]),...(C.errors||[])],[]);
  console.log('PASS r171 expired batches: sales take valid lots first and leave expired ones; the cashier cannot sell from an expired lot (checkout or tap); the owner is warned and decides, and the expired lot is recorded on the sale');
  process.exit(0);
})().catch(e=>{console.error(e);process.exit(1);});
