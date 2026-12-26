// r121 — البيع اليومي للقماش: تنبيه «آخر التوب» (فضلة)، تنبيه «لوط صبغة مختلف»، حاسبة الأمتار، حماية السعر للكاشير،
// حد خصم الكاشير الافتراضي، وملخص القماش في تقفيل اليوم (أمتار لكل قماش ولون بعد المرتجع، والفضلات، ورسالة واتساب).
const assert=require('node:assert/strict'),fs=require('node:fs/promises');const plain=v=>JSON.parse(JSON.stringify(v));
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
(async()=>{const pg=await createAccountingDatabase();const apps=[];try{
  for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  await pg.exec(await fs.readFile('tools/fixtures/stock-reservations.sql.reference','utf8'));
  for(const f of ['sns-r75-stock-integrity.sql','sns-r76-supplier-finance.sql','sns-r117-cairo-date.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  const day=(await pg.query('select current_date::text d')).rows[0].d;
  const owner=createShopApp(pg,ids.owner,'manager');apps.push(owner);owner.day(day);owner.online(true);
  owner.call(()=>{snsSetActivity('upholstery');db.branches=[{id:'main',name:'الرئيسي'},{id:'home',name:'مخزن البيت'}];db.settings.activeBranch='main';
    const roll=(id,roll,color,lot,qty)=>({id,name:'قطيفة',unit:'متر',cat:'أقمشة',qty,bq:{main:qty,home:0},cost:80,price:140,upholstery:{kind:'fabric',family:'قطيفة',color,roll,lot,widthCm:140}});
    db.products=[roll('r1','R-1','بيج','L-10',4),roll('r2','R-2','بيج','L-11',30),roll('r3','R-3','زيتي','',25),
      {id:'gl',name:'غرا',unit:'علبة',qty:50,bq:{main:50,home:0},cost:45,price:70,minPrice:60}];
    db.customers=[{id:'w1',name:'ورشة الأمل',phone:'01100000001',balance:0}];
    db.cash=[{id:'open',type:'in',amount:5000,desc:'رصيد أول',date:today(),acct:'cash'}];_rebuildCustIdx();_rebuildProdIdx();
    window.confirmBox=async()=>true;window.fatAskAccount=async()=>'cash';});
  await owner.sync();
  const sync=async(app=owner)=>{await app.evalJs('snsWaitForSync(CURRENT_ORG)');await app.sync();};
  const pick=(app,pid,metres)=>app.call(([pid,metres])=>{posTap(pid);const m=document.getElementById('up_pick_mode');m.value='m';m.dispatchEvent(new Event('change',{bubbles:true}));
    const a=document.getElementById('up_pick_amount');a.value=String(metres);a.dispatchEvent(new Event('input',{bubbles:true}));return document.getElementById('up_pick_info').textContent;},[pid,metres]);

  // ١) آخر التوب (الحد الافتراضي 3 متر لو التوب مالوش حد)
  owner.call(()=>{go('pos');cart=[];});
  assert.match(pick(owner,'r1',1.5),/ده آخر التوب: هيفضل 2\.5 متر/);
  assert.doesNotMatch(owner.call(()=>{document.getElementById('up_pick_amount').value='0.5';document.getElementById('up_pick_amount').dispatchEvent(new Event('input',{bubbles:true}));return document.getElementById('up_pick_info').textContent;}),/آخر التوب/);
  owner.call(()=>{db.settings.fabricRemnantAt=1;});assert.doesNotMatch(pick(owner,'r1',1.5),/آخر التوب/,'the owner can lower the threshold');owner.call(()=>{delete db.settings.fabricRemnantAt;closeModal();});
  console.log('PASS end-of-roll warning when what is left after the cut is ≤ 3 m (or the roll / shop threshold)');

  // ٢) لوط صبغة مختلف لنفس القماش واللون في نفس الطلب
  owner.call(()=>{cart=[];});pick(owner,'r1',2);owner.call(()=>document.getElementById('up_pick_add').click());
  assert.match(pick(owner,'r2',3),/لوط صبغة مختلف عن R-1 \(لوط L-10\)/);
  owner.call(()=>closeModal());assert.doesNotMatch(pick(owner,'r3',3),/لوط صبغة/,'another colour is not a clash');owner.call(()=>{closeModal();cart=[];renderCart();});
  console.log('PASS dye-lot warning when the same fabric and colour is cut from two lots in one order');

  // ٣) حاسبة الأمتار
  const m=owner.call(()=>[snsFabricCalcMetres({sofa3:1,sofa1:2},140),snsFabricCalcMetres({sofa3:1,sofa1:2},280),snsFabricCalcMetres({},140,{width:2,height:2.6}),snsFabricCalcMetres({},280,{width:2,height:2.6})]);
  assert.deepEqual(plain(m),[15,8.25,8.7,4.3].map(v=>Math.ceil(v*4-1e-9)/4));
  owner.call(()=>{snsFabricCalc();const f=document.querySelector('[data-fabric-calc]');f.elements.sofa2.value='1';f.elements.chair.value='2';f.elements.roll.value='r3';snsFabricCalcRefresh(f);});
  assert.match(owner.call(()=>document.querySelector('[data-calc-result]').textContent),/^11 متر/);
  owner.call(()=>snsFabricCalcAdd());owner.call(()=>document.getElementById('up_pick_add').click());
  assert.deepEqual(plain(owner.call(()=>cart.map(c=>[c.pid,c.qty]))),[['r3',11]],'the result goes to the cart in one tap');
  owner.call(()=>{snsFabricCalcEdit();const f=document.querySelector('[data-fabric-calc-edit]');f.elements.sofa2.value='7';snsFabricCalcSave(f);closeModal();cart=[];renderCart();});
  assert.equal(owner.call(()=>snsFabricCalcMetres({sofa2:1},140)),7,'the owner edits the figures');
  console.log('PASS metre calculator: sofas/chairs/curtains for 140 and 280 cm, rounded up to a quarter metre, added to the cart in one tap, figures editable by the owner');

  // ٤) حماية السعر: الكاشير مايبيعش تحت «أقل سعر» أو تحت التكلفة، والمالك يقدر
  const cashier=createShopApp(pg,ids.cashier,'cashier');apps.push(cashier);cashier.day(day);cashier.online(true);await cashier.evalJs('pullV2()');
  const sellAt=(app,pid,price)=>app.call(([pid,price])=>{go('pos');cart=[];posTap(pid);cart.at(-1).qty=1;cart.at(-1).price=price;cart.at(-1).customPrice=price;renderCart();const p=document.getElementById('posPay');p.value='cash';p.dispatchEvent(new Event('change',{bubbles:true}));
    const n=db.sales.length;posCheckout();try{closeModal();}catch(_){}return {sold:db.sales.length>n,toast:document.getElementById('toast')?.textContent||''};},[pid,price]);
  const low=sellAt(cashier,'gl',55);assert.equal(low.sold,false);assert.match(low.toast,/تحت المسموح.*غرا/);
  assert.equal(sellAt(cashier,'gl',65).sold,true,'above the floor is fine');await sync(cashier);await owner.evalJs('pullV2()');
  assert.equal(sellAt(owner,'gl',50).sold,true,'the owner can sell below the floor');await sync();
  assert.equal(cashier.call(()=>{const k=db.settings.maxDiscPercent;return k==null||k===''?'default':k;}),'default');
  assert.match(await fs.readFile('index.html','utf8'),/upholsteryActive\(\)\?5:0/);
  console.log('PASS price floor: a cashier cannot sell below the item lowest price (or cost); the owner can; the cashier discount cap defaults to 5% in a fabric shop');

  // ٥) ملخص القماش في التقفيل
  owner.call(()=>{go('pos');cart=[];});pick(owner,'r2',6);owner.call(()=>document.getElementById('up_pick_add').click());
  pick(owner,'r3',2.5);owner.call(()=>document.getElementById('up_pick_add').click());
  owner.call(()=>{const p=document.getElementById('posPay');p.value='cash';p.dispatchEvent(new Event('change',{bubbles:true}));posCheckout();try{closeModal();}catch(_){}});await sync();
  const sale=owner.call(()=>db.sales.reduce((a,b)=>(+b.no>+a.no?b:a)).id);
  owner.call(id=>{returnForm('sale',id);const i=retLines.findIndex(l=>l.pid==='r3');retLines[i].ret=2.5;calcRet();saveReturn();try{closeModal();}catch(_){}},sale);await sync();
  const z=owner.call(()=>snsZFabric(today()));
  assert.deepEqual(plain(z.rows.map(r=>[r.name,r.color,r.metres])),[['قطيفة','بيج',6]],'metres per fabric and colour, net of returns');
  assert.deepEqual(plain(z.remnants.map(r=>[r.roll.slice(0,4),r.qty])),[['RET-',2.5]],'the returned 2.5 m cut is a remnant; the 4 m roll is not');
  owner.call(()=>{window._zDate=today();go('zreport');});
  assert.match(owner.call(()=>document.querySelector('[data-z-fabric]').textContent),/القماش النهارده · 6 متر[\s\S]*أكتر لون اتباع/);
  assert.ok(owner.call(()=>!!document.querySelector('[data-z-wa]')));
  const text=owner.call(()=>snsZFabricText(today()));assert.match(text,/🧵 القماش: 6 متر/);assert.match(text,/• قطيفة بيج: 6 متر/);assert.match(text,/فضلات في المخزن: RET-\S+ 2\.5م/);
  console.log('PASS day close: fabric metres per fabric and colour after returns, top colour, rolls that became remnants, and a WhatsApp summary');
  for(const a of apps)assert.deepEqual(a.errors,[]);
}finally{for(const a of apps)try{a.close();}catch(_){}await pg.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
