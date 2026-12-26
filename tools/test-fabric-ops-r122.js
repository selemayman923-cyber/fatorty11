// r122 — إضافات آمنة لمحل الأقمشة (قراءة بس من البيانات): تنبيهات الأتواب (قرب يخلص / واقف)، قائمة «اطلب من المورد»،
// إعدادات القماش للمالك، وطرق الدفع (كاش، إنستاباي، فودافون كاش، تحويل، ودفع مقسوم) بتدخل حسابها الصح على الجهاز والخادم وفي التقفيل.
const assert=require('node:assert/strict'),fs=require('node:fs/promises');const plain=v=>JSON.parse(JSON.stringify(v));const r2=v=>Math.round(v*100)/100+0;
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
(async()=>{const pg=await createAccountingDatabase();const apps=[];try{
  for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  await pg.exec(await fs.readFile('tools/fixtures/stock-reservations.sql.reference','utf8'));
  for(const f of ['sns-r75-stock-integrity.sql','sns-r76-supplier-finance.sql','sns-r117-cairo-date.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  const day=(await pg.query('select current_date::text d')).rows[0].d;
  const owner=createShopApp(pg,ids.owner,'manager');apps.push(owner);owner.day(day);owner.online(true);
  owner.call(day=>{snsSetActivity('upholstery');db.branches=[{id:'main',name:'الرئيسي'},{id:'home',name:'مخزن البيت'}];db.settings.activeBranch='main';
    const ago=n=>{const d=new Date(day+'T00:00:00Z');d.setUTCDate(d.getUTCDate()-n);return d.toISOString().slice(0,10);};
    const roll=(id,roll,color,qty,extra={})=>({id,name:'قطيفة',unit:'متر',cat:'أقمشة',qty,bq:{main:qty,home:0},cost:80,price:140,upholstery:{kind:'fabric',family:'قطيفة',color,roll,widthCm:140},...extra});
    db.suppliers=[{id:'s1',name:'مصنع المحلة',phone:'01200000001',balance:0}];
    db.products=[roll('a1','A-1','بيج',4,{supplierId:'s1'}),roll('a2','A-2','بيج',3),roll('b1','B-1','زيتي',45),roll('c1','C-1','نبيتي',30),
      {id:'gl',name:'غرا',unit:'علبة',qty:50,bq:{main:50,home:0},cost:45,price:70}];
    db.stockMoves=[{id:'m1',pid:'c1',type:'in',qty:30,date:ago(40)},{id:'m2',pid:'b1',type:'in',qty:45,date:ago(3)},{id:'m3',pid:'a1',type:'in',qty:20,date:ago(20)}];
    db.banks=[{id:'ip',name:'إنستاباي',opening:0,openingDate:day},{id:'vf',name:'فودافون كاش',opening:0,openingDate:day}];
    db.customers=[{id:'w1',name:'ورشة الأمل',phone:'01100000001',balance:0}];
    db.cash=[{id:'open',type:'in',amount:1000,desc:'رصيد أول',date:today(),acct:'cash'}];_rebuildCustIdx();_rebuildProdIdx();
    window.confirmBox=async()=>true;window.fatAskAccount=async()=>'cash';},day);
  await owner.sync();
  const sync=async()=>{await owner.evalJs('snsWaitForSync(CURRENT_ORG)');await owner.sync();};

  // ١) تنبيهات الأتواب
  owner.call(()=>{go('pos');cart=[];posTap('a1');const m=document.getElementById('up_pick_mode');m.value='m';m.dispatchEvent(new Event('change',{bubbles:true}));
    const a=document.getElementById('up_pick_amount');a.value='2';a.dispatchEvent(new Event('input',{bubbles:true}));document.getElementById('up_pick_add').click();
    const p=document.getElementById('posPay');p.value='cash';p.dispatchEvent(new Event('change',{bubbles:true}));posCheckout();try{closeModal();}catch(_){}});await sync();
  const a=plain(owner.call(()=>snsFabricAlerts()));
  assert.deepEqual(a.low.map(g=>[g.name,g.color,g.metres,g.sold30,g.supplier,g.suggest]),[['قطيفة','بيج',5,2,'مصنع المحلة',15]],'beige: 2+3 m left across two rolls → order 2×10−5 = 15 m');
  assert.deepEqual(a.stale.map(r=>[r.roll,r.days]),[['C-1',40]],'a roll with no sale or receipt for 40 days; a roll received 3 days ago is not idle');
  const before=plain(owner.call(()=>({products:db.products.map(p=>[p.id,p.qty]),cash:cashBalance()})));
  owner.call(()=>{go('products');});assert.match(owner.call(()=>document.querySelector('[data-fabric-alerts-open]').textContent),/\(2\)/);
  owner.call(()=>snsFabricAlertsModal());
  assert.match(owner.call(()=>document.querySelector('[data-fabric-alerts]').textContent),/اطلب 15 م[\s\S]*C-1/);
  assert.match(owner.call(()=>snsFabricReorderText()),/• قطيفة بيج: 15 متر \(مصنع المحلة\)/);
  assert.deepEqual(plain(owner.call(()=>({products:db.products.map(p=>[p.id,p.qty]),cash:cashBalance()}))),before,'alerts only read');
  owner.call(()=>{snsFabricSettingsForm();const f=document.querySelector('[data-fabric-settings]');f.elements.lowAt.value='4';f.elements.staleDays.value='60';f.elements.remnantAt.value='2';snsSaveFabricSettings(f);closeModal();});
  const b=plain(owner.call(()=>snsFabricAlerts()));assert.equal(b.low.length,0);assert.equal(b.stale.length,0);
  assert.equal(owner.call(()=>snsFabricRemnantAt(findProduct('b1'))),2,'the shop remnant limit is the new setting');
  await sync();assert.equal((await pg.query("select coalesce(data->'settings'->>'fabricLowAt',data->>'fabricLowAt')::numeric v from public.v2_settings where org_id=$1",[ids.mainShop])).rows[0]?.v,'4');
  owner.call(()=>{Object.assign(db.settings,{fabricLowAt:10,fabricStaleDays:14});window._zDate=today();go('zreport');});
  assert.match(owner.call(()=>document.querySelector('[data-z-fabric-alerts]')?.textContent||''),/قماش قرب يخلص: 1 · أتواب واقفة: 1/);
  console.log('PASS roll alerts: low fabric per colour across rolls with a suggested order and supplier, idle rolls, WhatsApp order text, owner settings saved to the server, a line in the day close — and nothing in stock or cash changes');

  // ٢) طرق الدفع
  const pay=(method,acct,{splitCash=0,splitAcct=''}={})=>owner.call(([method,acct,splitCash,splitAcct])=>{go('pos');cart=[];posTap('gl');cart.at(-1).qty=2;renderCart();
    const p=document.getElementById('posPay');p.value=method;p.dispatchEvent(new Event('change',{bubbles:true}));
    if(acct){const x=document.getElementById('posPayAcct');if(x){x.value=acct;x.dispatchEvent(new Event('change',{bubbles:true}));}}
    if(method==='split'){const c=document.getElementById('posSplitCash');c.value=String(splitCash);c.dispatchEvent(new Event('input',{bubbles:true}));
      const k=document.getElementById('posSplitCard');k.value=String(140-splitCash);k.dispatchEvent(new Event('input',{bubbles:true}));
      const s=document.getElementById('posSplitAcct');if(s){s.value=splitAcct;s.dispatchEvent(new Event('change',{bubbles:true}));}}
    const n=db.sales.length;posCheckout();try{closeModal();}catch(_){}return db.sales.length>n?db.sales.reduce((a,b)=>(+b.no>+a.no?b:a)).id:document.getElementById('toast')?.textContent;},[method,acct,splitCash,splitAcct]);
  const bal=()=>plain(owner.call(()=>({cash:r2(cashBalance()),ip:r2(bankBalance('ip')),vf:r2(bankBalance('vf'))})));
  const b0=bal();
  assert.ok(pay('cash'));await sync();assert.deepEqual(bal(),{...b0,cash:r2(b0.cash+140)},'cash → the drawer');
  assert.ok(pay('card','ip'));await sync();assert.deepEqual(bal(),{...b0,cash:r2(b0.cash+140),ip:140},'card/InstaPay → InstaPay');
  assert.ok(pay('wallet','vf'));await sync();assert.deepEqual(bal(),{cash:r2(b0.cash+140),ip:140,vf:140},'wallet → Vodafone Cash');
  const sp=pay('split','',{splitCash:50,splitAcct:'vf'});assert.ok(sp,'split sale');await sync();
  assert.deepEqual(bal(),{cash:r2(b0.cash+190),ip:140,vf:230},'split: 50 cash + 90 Vodafone Cash');
  const srv=(await pg.query("select data->>'acct' a, sum((data->>'amount')::numeric) n from public.v2_records where org_id=$1 and kind='cash' and data->>'type'='in' group by 1 order by 1",[ids.mainShop])).rows;
  const srvMap=Object.fromEntries(srv.map(r=>[r.a,+r.n]));assert.equal(srvMap.ip,140);assert.equal(srvMap.vf,230);
  owner.call(()=>{window._zDate=today();go('zreport');});
  const z=owner.call(()=>document.getElementById('content').textContent);
  assert.match(z,/نقدي/);assert.match(z,/بطاقة\/محفظة/);assert.match(z,/مقسّم/);assert.doesNotMatch(z,/\bcredit\b|\bbank\b|\bcard\b|\bsplit\b|\bwallet\b/,'no English payment names');
  const t=owner.call(()=>{const x=fatTrialBalance('','');return r2((x.totalDebit||0)-(x.totalCredit||0));});assert.equal(t,0,'books balanced');
  console.log('PASS payments: cash → drawer, InstaPay and Vodafone Cash → their accounts, split cash + wallet → both, same on the server, Arabic names in the day close, books balanced');
  for(const x of apps)assert.deepEqual(x.errors,[]);
}finally{for(const x of apps)try{x.close();}catch(_){}await pg.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
