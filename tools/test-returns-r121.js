// r121 — المرتجع الجزئي والاستبدال وسياسة المرتجع في محل الأقمشة، على خادم حقيقي (PGlite) بكل الحمايات.
// سؤال صاحب المحل: «فاتورة فيها 5 حاجات، الزبون رجّع 3 وخد 2». بعد كل خطوة: المخزن (والمخزنين) ورصيد الزبون
// وباقي الفاتورة والخزنة والكشف والقيود على الجهاز = الخادم، والقيود متوازنة، ومفيش رقم بالسالب.
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const plain=v=>JSON.parse(JSON.stringify(v));const r2=v=>Math.round(v*100)/100+0;
(async()=>{const pg=await createAccountingDatabase();const apps=[];try{
  for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  await pg.exec(await fs.readFile('tools/fixtures/stock-reservations.sql.reference','utf8'));
  for(const f of ['sns-r75-stock-integrity.sql','sns-r76-supplier-finance.sql','sns-r117-cairo-date.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  const day=(await pg.query('select current_date::text d')).rows[0].d;
  const owner=createShopApp(pg,ids.owner,'manager');apps.push(owner);owner.day(day);owner.online(true);
  owner.call(()=>{snsSetActivity('upholstery');db.branches=[{id:'main',name:'الرئيسي'},{id:'home',name:'مخزن البيت'}];db.settings.activeBranch='main';
    const p=(id,name,unit,qty,cost,price,home=0,extra={})=>({id,name,unit,qty:qty+home,bq:{main:qty,home},cost,price,...extra});
    db.products=[p('gl','غرا','علبة',100,45,70,20),p('zp','سوستة','قطعة',500,3,6.5,100),p('fb','فيبر','شنطة',80,30,55),p('th','خيط','بكرة',200,8,15),p('pl','مخدة','قطعة',40,60,110),
      p('fab','قطيفة بيج','متر',50,80,140,0,{cat:'أقمشة',upholstery:{kind:'fabric',color:'بيج',roll:'R-77',widthCm:140}})];
    db.customers=[{id:'w1',name:'ورشة الأمل',phone:'01100000001',balance:0},{id:'w2',name:'زبون قطاعي',phone:'01100000002',balance:0}];
    db.cash=[{id:'open',type:'in',amount:20000,desc:'رصيد أول',date:today(),acct:'cash'}];_rebuildCustIdx();_rebuildProdIdx();
    window.confirmBox=async()=>true;window.fatAskAccount=async()=>'cash';window.promptBox=async()=>'';});
  await owner.sync();
  const tb0=owner.call(()=>{const t=fatTrialBalance('','');return r2((t.totalDebit||0)-(t.totalCredit||0));});
  const sync=async(app=owner)=>{await app.evalJs('snsWaitForSync(CURRENT_ORG)');await app.sync();};
  const toast=(app=owner)=>app.call(()=>document.getElementById('toast')?.textContent||'');
  const state=async()=>{const s=plain(owner.call(()=>{const stmt=c=>r2(snsPartyStatementRows('customer',c).reduce((a,x)=>a+(+x.debit||0)-(+x.credit||0),0));const t=fatTrialBalance('','');
    return {customers:db.customers.map(c=>[c.id,r2(+c.balance||0),stmt(c)]).sort(),sales:db.sales.map(x=>[x.id,r2(x.dueAmount||0)]).sort(),cash:r2(cashBalance()),
      stock:db.products.map(p=>[p.id,+(+p.qty).toFixed(4),+(Object.values(p.bq||{}).reduce((a,b)=>a+(+b||0),0)).toFixed(4),Object.values(p.bq||{}).every(v=>+v>=-1e-9)]).sort(),
      tb:r2((t.totalDebit||0)-(t.totalCredit||0)),outbox:!!snsReadOutbox()};}));
    for(const [id,b,st] of s.customers)assert.equal(b,st,'statement = balance '+id);
    for(const [id,q,bq,ok] of s.stock){assert.equal(q,bq,'sum of warehouses = qty '+id);assert.ok(ok&&q>=0,'no negative stock '+id);}
    assert.ok(s.cash>=0);assert.equal(s.tb,tb0,'books balanced');assert.equal(s.outbox,false,'synced');
    const srv=Object.fromEntries((await pg.query("select kind||':'||local_id k,data from public.v2_records where org_id=$1 and kind in ('customers','products','sales')",[ids.mainShop])).rows.map(r=>[r.k,r.data]));
    for(const [id,b] of s.customers)assert.equal(r2(+srv['customers:'+id].balance),b,'server balance '+id);
    for(const [id,q] of s.stock)assert.equal(+(+srv['products:'+id].qty).toFixed(4),q,'server stock '+id);
    for(const [id,due] of s.sales)assert.equal(r2(+srv['sales:'+id].dueAmount||0),due,'server due '+id);
    return s;};
  const qty=(pid,b)=>owner.call(([pid,b])=>b?+(+findProduct(pid).bq[b]).toFixed(4):+(+findProduct(pid).qty).toFixed(4),[pid,b]);
  const sell=(app,customer,lines,pay,{discountPct=0,branch='main'}={})=>app.call(([customer,lines,pay,discountPct,branch])=>{
    db.settings.activeBranch=branch;go('pos');cart=[];
    for(const [pid,q,yd] of lines){posTap(pid);if(yd){const m=document.getElementById('up_pick_mode');m.value='yd';m.dispatchEvent(new Event('change',{bubbles:true}));const a=document.getElementById('up_pick_amount');a.value=String(q);a.dispatchEvent(new Event('input',{bubbles:true}));document.getElementById('up_pick_add').click();}else{cart.at(-1).qty=q;}}
    renderCart();
    const s=document.getElementById('posCustomer');s.value=customer;s.dispatchEvent(new Event('change',{bubbles:true}));
    const p=document.getElementById('posPay');p.value=pay;p.dispatchEvent(new Event('change',{bubbles:true}));
    if(discountPct){if(!window._discPct)toggleDiscMode();const di=document.getElementById('posDisc');di.value=String(discountPct);di.dispatchEvent(new Event('input',{bubbles:true}));posUpdateTotals();}const n=db.sales.length;posCheckout();try{closeModal();}catch(_){}
    if(window._discPct)toggleDiscMode();posDiscount=0;const di2=document.getElementById('posDisc');if(di2)di2.value='';db.settings.activeBranch='main';return db.sales.length>n?db.sales.at(-1).id:null;},[customer,lines,pay,discountPct,branch]);
  const doReturn=async(app,saleId,amounts,{reason='الكمية زيادة',exchange=false}={})=>{
    app.call(([id,amounts,reason])=>{returnForm('sale',id);for(const [pid,q] of Object.entries(amounts)){const i=retLines.findIndex(l=>l.pid===pid);retLines[i].ret=q;}
      calcRet();const r=document.getElementById('retReason');if(r){if(reason&&![...r.options].some(o=>o.value===reason))r.add(new Option(reason,reason));r.value=reason;}},[saleId,amounts,reason]);
    const n=app.call(()=>db.returns.length);await app.evalJs(`saveReturn(${exchange?'{exchange:true}':''})`);try{app.call(()=>closeModal());}catch(_){}
    return app.call(n=>db.returns.length>n?db.returns.reduce((a,b)=>(+b.no>+a.no?b:a)):null,n);};

  // ── ١) 5 بنود، اتدفع جزء، رجّع 3 بكميات جزئية وخد 2 ──
  const A=sell(owner,'w1',[['gl',4],['zp',20],['fb',3],['th',10],['pl',2]],'credit');assert.ok(A);await sync();
  const totalA=owner.call(id=>db.sales.find(s=>s.id===id).total,A);assert.equal(totalA,r2(4*70+20*6.5+3*55+10*15+2*110));
  await owner.evalJs(`snsSettleParty('sale','w1',{preset:{amount:${r2(totalA-400)},account:'cash'}})`);await sync();
  const s0=await state();assert.equal(owner.call(id=>db.sales.find(s=>s.id===id).dueAmount,A),400);
  const stock0={gl:qty('gl'),zp:qty('zp'),fb:qty('fb'),th:qty('th'),pl:qty('pl')};
  const r1=await doReturn(owner,A,{gl:2,zp:5,pl:1});await sync();
  assert.ok(r1,'return recorded '+toast());assert.equal(r1.reason,'الكمية زيادة');
  const R1=r2(2*70+5*6.5+110);assert.equal(r1.total,R1);
  assert.deepEqual({gl:qty('gl'),zp:qty('zp'),fb:qty('fb'),th:qty('th'),pl:qty('pl')},{...stock0,gl:stock0.gl+2,zp:stock0.zp+5,pl:stock0.pl+1},'3 lines back in stock, 2 kept');
  let s1=await state();
  assert.equal(owner.call(id=>db.sales.find(s=>s.id===id).dueAmount,A),r2(400-R1),'return comes off what is still due');
  assert.equal(s1.cash,s0.cash,'no cash while the invoice still has a balance');
  // مرتجع تاني على نفس الفاتورة: أكتر من المتاح مرفوض، والباقي بيعدّي الباقي → الزيادة فلوس
  owner.call(id=>{returnForm('sale',id);},A);
  assert.equal(owner.call(()=>retLines.find(l=>l.pid==='gl')._maxRet),2);assert.equal(owner.call(()=>retLines.find(l=>l.pid==='pl')._maxRet),1);owner.call(()=>closeModal());
  const r2nd=await doReturn(owner,A,{gl:2,th:10,fb:3});await sync();
  const R2=r2(2*70+10*15+3*55),excess=r2(R2-r2(400-R1));
  const s2=await state();
  assert.equal(owner.call(id=>db.sales.find(s=>s.id===id).dueAmount,A),0);assert.equal(s2.cash,r2(s1.cash-excess),'the part above what was due is refunded in cash');
  assert.equal(r2nd.total,R2);
  owner.call(id=>returnForm('sale',id),A);assert.equal(owner.call(()=>retLines.find(l=>l.pid==='gl')._maxRet),0);owner.call(()=>closeModal());
  console.log('PASS 5-line credit invoice partly paid: return 3 lines in part → stock back for those only, due reduced first with no cash; a second return above what is due refunds the excess in cash; returnable quantities shrink');

  // ── ٢) خصم على الإجمالي → المرتجع بنصيبه ──
  const B=sell(owner,'',[['gl',10]],'cash',{discountPct:10});await sync();
  assert.equal(owner.call(id=>db.sales.find(s=>s.id===id).total,B),630,'10% invoice discount applied');
  const cB=(await state()).cash;const rB=await doReturn(owner,B,{gl:5});await sync();
  assert.equal(r2(rB.total+(rB.vat||0)),r2(5*70*0.9),'return carries its share of the invoice discount');
  assert.equal((await state()).cash,r2(cB-5*70*0.9));
  console.log('PASS invoice-level discount: the return refunds its share (5 × 70 × 90%)');

  // ── ٣) قماش اتباع بالياردة وراجع بالمتر → قصّة مستقلة ──
  const fab0=qty('fab'),products0=owner.call(()=>db.products.length);
  const C=sell(owner,'',[['fab',2.5,'yd']],'cash');assert.ok(C,'fabric sale '+toast());await sync();
  const soldM=owner.call(id=>db.sales.find(s=>s.id===id).items[0].qty,C);assert.equal(soldM,2.286);
  const rC=await doReturn(owner,C,{fab:2.286},{reason:'اللون مختلف'});await sync();
  assert.ok(rC,'fabric return '+toast());
  assert.equal(qty('fab'),+(fab0-2.286).toFixed(4),'the roll does not grow back');
  const cut=owner.call(n=>db.products.slice(n).map(p=>({qty:+p.qty,main:+p.bq.main,roll:p.upholstery?.roll||''})),products0);
  assert.equal(cut.length,1);assert.equal(cut[0].qty,2.286);assert.equal(cut[0].main,2.286);
  await state();
  console.log('PASS fabric sold in yards comes back in metres as its own cut piece; the roll stays as it was');

  // ── ٤) فاتورة من مخزن البيت ──
  const home0=qty('zp','home'),main0=qty('zp','main');
  const D=sell(owner,'',[['zp',10]],'cash',{branch:'home'});await sync();
  assert.equal(qty('zp','home'),home0-10);
  await doReturn(owner,D,{zp:4});await sync();
  assert.deepEqual([qty('zp','home'),qty('zp','main')],[home0-6,main0],'returned to مخزن البيت, the main warehouse untouched');
  await state();
  console.log('PASS a sale from مخزن البيت returns to مخزن البيت');

  // ── ٥) استبدال من الفاتورة: الفرق موجب، وسالب، وعلى حساب ورشة ──
  const E=sell(owner,'w2',[['gl',5]],'cash');await sync();const cE=(await state()).cash;
  const rE=await doReturn(owner,E,{gl:2},{reason:'استبدال بصنف تاني',exchange:true});await sync();
  assert.equal(rE.exchange,true);assert.equal(owner.call(()=>current),'pos');
  assert.equal(owner.call(()=>document.getElementById('posCustomer').value),'w2','the till opens on the same customer');
  assert.equal(owner.call(()=>window._snsExchange?.amount),140);
  const E2=owner.call(()=>{cart=[];posTap('zp');cart.at(-1).qty=30;renderCart();posUpdateTotals();
    const hint=document.querySelector('.sns-exchange-hint')?.textContent||'';const p=document.getElementById('posPay');p.value='cash';p.dispatchEvent(new Event('change',{bubbles:true}));
    const n=db.sales.length;posCheckout();try{closeModal();}catch(_){}return {id:db.sales.length>n?db.sales.at(-1).id:null,hint};});
  assert.match(E2.hint,/الزبون يدفع الفرق.*55/);await sync();
  assert.equal((await state()).cash,r2(cE-140+195),'the drawer moves by the difference only');
  assert.deepEqual(plain(owner.call(id=>db.sales.find(s=>s.id===id).exchangeOf,E2.id)),{retId:rE.id,no:rE.no});
  const slip=owner.call(id=>snsExchangeSlipHtml(db.sales.find(s=>s.id===id)),E2.id);
  assert.match(slip,/اللي رجع/);assert.match(slip,/الزبون دفع الفرق/);assert.match(slip,/55\.00/);
  owner.call(id=>viewInvoice('sale',id),E2.id);assert.ok(owner.call(()=>!!document.querySelector('[data-exchange-slip-open]')));owner.call(()=>closeModal());
  // فرق سالب
  const F=sell(owner,'w2',[['pl',2]],'cash');await sync();const cF=(await state()).cash;
  await doReturn(owner,F,{pl:2},{exchange:true});await sync();
  const F2=owner.call(()=>{cart=[];posTap('th');cart.at(-1).qty=4;renderCart();const p=document.getElementById('posPay');p.value='cash';p.dispatchEvent(new Event('change',{bubbles:true}));const n=db.sales.length;posCheckout();try{closeModal();}catch(_){}return db.sales.at(-1).id;});await sync();
  assert.equal((await state()).cash,r2(cF-220+60));assert.match(owner.call(id=>snsExchangeSlipHtml(db.sales.find(s=>s.id===id)),F2),/رجعنا للزبون الفرق[\s\S]*160\.00/);
  // ورشة آجل: المرتجع بينزل من حسابها والجديد آجل
  const G=sell(owner,'w1',[['gl',3]],'credit');await sync();const bG=(await state()).customers.find(c=>c[0]==='w1')[1];
  await doReturn(owner,G,{gl:3},{exchange:true});assert.equal(owner.call(()=>window._snsExchange?.mode),'credit');
  owner.call(()=>{cart=[];posTap('fb');cart.at(-1).qty=2;renderCart();const p=document.getElementById('posPay');p.value='credit';p.dispatchEvent(new Event('change',{bubbles:true}));posCheckout();try{closeModal();}catch(_){}});await sync();
  assert.equal((await state()).customers.find(c=>c[0]==='w1')[1],r2(bG-210+110));
  // استبدال اتساب في النص: المرتجع لوحده سليم، والبيعة الجاية لزبون تاني مابتتربطش
  const H=sell(owner,'w2',[['gl',1]],'cash');await sync();await doReturn(owner,H,{gl:1},{exchange:true});await sync();
  owner.call(()=>go('dashboard'));const other=sell(owner,'w1',[['th',1]],'cash');await sync();
  assert.equal(owner.call(id=>db.sales.find(s=>s.id===id).exchangeOf,other),undefined);
  await state();
  console.log('PASS exchange from the invoice: return recorded first, till opens on the customer, the hint and the slip show the difference (pay / give back / on the workshop account); the drawer moves by the difference; an abandoned exchange stays a clean return and is not linked to another customer');

  // ── ٦) سياسة المرتجع ──
  owner.day('2026-11-20');const old=sell(owner,'w2',[['gl',2],['zp',10]],'cash');assert.ok(old);await sync();owner.day(day);
  owner.call(()=>{db.settings.granPerms={cashier:{refund:1}};db.settings.returnPolicy={days:14,cutFabric:true,cashierMax:100};});await sync();
  // الكاشير: الخادم مابيسمحش له يزوّد مخزن، فالمرتجع بيترفض من الأول برسالة واضحة (من غير مزامنة واقفة)
  const cashier=createShopApp(pg,ids.cashier,'cashier');apps.push(cashier);cashier.day(day);cashier.online(true);await cashier.evalJs('pullV2()');
  const fresh=sell(owner,'w2',[['gl',3]],'cash');await sync();await cashier.evalJs('pullV2()');
  assert.equal(await doReturn(cashier,fresh,{gl:1},{reason:'عيب في البضاعة'}),null);assert.match(toast(cashier),/لصاحب المحل أو المحاسب/);
  assert.equal(cashier.call(()=>!!snsReadOutbox()),false,'nothing stuck on the cashier device');
  // المحاسب: السياسة بتتطبق عليه
  const acc=createShopApp(pg,ids.accountant,'accountant');apps.push(acc);acc.day(day);acc.online(true);await acc.evalJs('pullV2()');
  acc.call(()=>{window.confirmBox=async()=>true;});
  assert.equal(await doReturn(acc,old,{zp:1},{reason:'الكمية زيادة'}),null);assert.match(toast(acc),/خارج سياسة المحل.*عدّى عليها/);
  assert.equal(await doReturn(acc,fresh,{gl:1},{reason:''}),null);assert.match(toast(acc),/اختار سبب المرتجع/);
  assert.equal(await doReturn(acc,fresh,{gl:2},{reason:'عيب في البضاعة'}),null);assert.match(toast(acc),/أكبر من حد الموظف/);
  const ok=await doReturn(acc,fresh,{gl:1},{reason:'عيب في البضاعة'});assert.ok(ok,'staff return within policy '+toast(acc));await sync(acc);await owner.evalJs('pullV2()');
  owner.call(()=>{window.confirmBox=async()=>false;});assert.equal(await doReturn(owner,old,{zp:2}),null,'owner declined the override');
  owner.call(()=>{window.confirmBox=async()=>true;});assert.ok(await doReturn(owner,old,{zp:2}),'owner can override after confirming');await sync();
  owner.call(id=>returnForm('sale',id),old);assert.match(owner.call(()=>document.querySelector('.sns-ret-policy').textContent),/خارج المدة/);owner.call(()=>closeModal());
  owner.call(()=>{db.settings.returnPolicy={days:14,cutFabric:false,cashierMax:0};});
  const C2=sell(owner,'',[['fab',1,'yd']],'cash');await sync();owner.call(()=>{window.confirmBox=async()=>false;});
  assert.equal(await doReturn(owner,C2,{fab:0.914}),null,'cut fabric not returnable unless the owner confirms');
  owner.call(()=>{window.confirmBox=async()=>true;});
  owner.call(()=>{go('returns');});assert.ok(owner.call(()=>!!document.querySelector('[data-return-policy-open]')));
  owner.call(()=>snsReturnPolicyForm());owner.call(()=>{const f=document.querySelector('[data-return-policy]');f.elements.days.value='7';f.elements.cutFabric.checked=true;f.elements.cashierMax.value='500';snsSaveReturnPolicy(f);});
  assert.deepEqual(plain(owner.call(()=>db.settings.returnPolicy)),{days:7,cutFabric:true,cashierMax:500});
  await sync();await state();
  console.log('PASS return policy: a cashier return is refused up front (the server does not let a cashier add stock) with nothing stuck; staff (accountant) cannot return outside the days, above the limit, or without a reason; the owner can after confirming; cut fabric can be closed; the owner edits the policy');
  // ── ٧) إلغاء فاتورة اتعملت بالغلط في نفس اليوم ──
  await owner.evalJs('pullV2()');const beforeVoid=await state();
  const V=sell(owner,'w1',[['gl',2],['zp',6]],'credit');await sync();
  const W=sell(owner,'',[['th',3]],'cash');await sync();
  await owner.evalJs(`delSale(${JSON.stringify(V)},'اتسجلت على الورشة الغلط')`);await sync();
  await owner.evalJs(`delSale(${JSON.stringify(W)},'اتسجلت مرتين')`);await sync();
  const afterVoid=await state();
  for(const k of ['customers','cash','stock'])assert.deepEqual(afterVoid[k],beforeVoid[k],'voiding the invoice restores '+k);
  assert.ok(owner.call(id=>db.sales.find(s=>s.id===id).voided,V));
  console.log('PASS voiding a mistaken invoice the same day (credit and cash) puts back stock, cash and the workshop balance on device and server');
  for(const a of apps)assert.deepEqual(a.errors,[]);
}finally{for(const a of apps)try{a.close();}catch(_){}await pg.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
