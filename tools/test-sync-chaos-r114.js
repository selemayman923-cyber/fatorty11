// r114 — فوضى المزامنة: جهازين أوفلاين بيبيعوا من نفس الصنف أكتر من رصيده، بـ3 ترتيبات للمزامنة، ورد ضايع في نص المزامنة.
// المطلوب: مفيش رصيد سالب على الخادم، مفيش فاتورة متكررة، والفاتورة اللي مالهاش رصيد يا تتقبل بتسوية واضحة يا تترفض بوضوح — ماتختفيش.
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const plain=v=>JSON.parse(JSON.stringify(v));
async function shop(stock){
  const pg=await createAccountingDatabase();const apps=[];
  for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  await pg.exec(await fs.readFile('tools/fixtures/stock-reservations.sql.reference','utf8'));
  await pg.exec(await fs.readFile('supabase/sns-r75-stock-integrity.sql','utf8'));
  const owner=createShopApp(pg,ids.owner,'manager');apps.push(owner);owner.day('2026-12-21');owner.online(true);
  owner.call(stock=>{snsSetActivity('upholstery');db.branches=[{id:'main',name:'الفرع الرئيسي'},{id:'home',name:'مخزن البيت'}];
    db.products=[{id:'z',name:'سوستة',cat:'إكسسوارات',unit:'قطعة',qty:stock,bq:{main:stock,home:0},cost:8,price:15}];
    db.settings.deviceNumbering=true;db.settings.activeBranch='main';_rebuildProdIdx();localStorage.setItem('sns_device_code','A');},stock);
  await owner.sync();
  const cashier=createShopApp(pg,ids.cashier,'cashier');apps.push(cashier);cashier.day('2026-12-21');cashier.online(true);await cashier.hydrateFromDatabase();
  cashier.call(()=>{snsSetActivity('upholstery');window._fatMyBranch='main';db.settings.activeBranch='main';snsSetDeviceCode('B');});
  await cashier.sync();
  return {pg,apps,owner,cashier};
}
const sell=(app,n)=>app.call(n=>{go('pos');cart=[];for(let i=0;i<n;i++)addToCart('z');posCheckout();try{closeModal();}catch(_){}const s=db.sales.at(-1);return s?.devNo||null;},n);
const trySync=async app=>{try{await app.evalJs('syncV2()');return {error:null,outbox:!!app.evalJs('snsReadOutbox()')};}catch(e){return {error:String(e.message||e).slice(0,160),outbox:!!app.evalJs('snsReadOutbox()')};}};
const server=async pg=>{
  const sales=(await pg.query("select data from public.v2_records where kind='sales'")).rows.map(r=>plain(r.data));
  const product=plain((await pg.query("select data from public.v2_records where kind='products' and local_id='z'")).rows[0].data);
  return {sales:sales.map(s=>s.devNo).sort(),qty:product.qty,main:product.bq.main};
};
(async()=>{
  const report=[];
  for(const order of ['A then B','B then A','together']){
    const {pg,apps,owner,cashier}=await shop(5);
    try{
      owner.online(false);cashier.online(false);
      const made=[sell(owner,3),sell(cashier,3)];
      owner.online(true);cashier.online(true);
      let results;
      if(order==='A then B')results=[await trySync(owner),await trySync(cashier)];
      else if(order==='B then A'){const b=await trySync(cashier);results=[await trySync(owner),b];}
      else results=await Promise.all([trySync(owner),trySync(cashier)]);
      // a second attempt, as the app would retry
      const retry=[await trySync(owner),await trySync(cashier)];
      // the app's own path (save → syncV2) shows the cashier what happened
      for(const app of [owner,cashier])if(app.evalJs('snsReadOutbox()')){app.evalJs("document.getElementById('toast').textContent=''");await app.evalJs('save()');}
      const srv=await server(pg);
      const toasts=[owner,cashier].map(a=>a.call(()=>document.getElementById('toast')?.textContent||''));
      const loser=[owner,cashier].findIndex(app=>!!app.evalJs('snsReadOutbox()'));
      if(loser>=0)assert.match(toasts[loser],/«سوستة» اتباع من جهازين.*ناقص 1.*كلّم المدير/,`${order}: the stuck till must say why: ${toasts[loser]}`);
      const local=[owner,cashier].map(a=>a.call(()=>({sales:db.sales.map(s=>s.devNo),qty:findProduct('z').qty,flag:db.sales.filter(s=>s.stockReview||s.needsReview||s.syncReview).length})));
      report.push({order,made,results,retry,srv,local,toasts:toasts.map(t=>t.slice(0,140)),errors:apps.map(a=>a.errors)});
      assert.ok(srv.main>=0&&srv.qty>=0,`${order}: negative stock on the server ${JSON.stringify(srv)}`);
      assert.equal(new Set(srv.sales).size,srv.sales.length,`${order}: duplicate sale on the server`);
      // every sale made offline is either on the server or still visibly pending on its device — never silently gone
      for(const [i,app] of [owner,cashier].entries()){
        const dev=made[i];const onServer=srv.sales.includes(dev);const pending=!!app.evalJs('snsReadOutbox()');
        assert.ok(onServer||pending,`${order}: sale ${dev} vanished (not on server, nothing pending)`);
      }
    }finally{for(const a of apps)a.close();await pg.close();}
  }
  // after losing the race, the same till keeps selling normally: do its later sales still reach the server?
  if(process.env.SYNC_EXPLORE){
    const {pg,apps,owner,cashier}=await shop(5);
    try{
      owner.online(false);cashier.online(false);sell(owner,3);sell(cashier,3);owner.online(true);cashier.online(true);
      const a=await trySync(owner),b=await trySync(cashier);
      const later=sell(cashier,1);const tries=[];for(let i=0;i<3;i++)tries.push(await trySync(cashier));
      const srv=await server(pg);
      const local=cashier.call(()=>({sales:db.sales.map(s=>s.devNo),qty:findProduct('z').qty}));
      const health=cashier.call(()=>{go('syncHealth');return document.getElementById('content').textContent.replace(/\s+/g,' ').slice(0,600);});
      console.log(JSON.stringify({a,b,later,tries,srv,local,health},null,1));
    }finally{for(const x of apps)x.close();await pg.close();}
    return;
  }
  // lost reply: the server saved the sale but the answer never arrived — the retry must not send it twice
  {
    const {pg,apps,owner}=await shop(10);
    try{
      sell(owner,2);owner.loseReply();
      const first=await trySync(owner);const second=await trySync(owner);
      const srv=await server(pg);
      report.push({order:'lost reply',first,second,srv});
      assert.deepEqual([srv.sales.length,srv.qty],[1,8],'lost reply: '+JSON.stringify(srv));
      const third=await trySync(owner);const srv3=await server(pg);
      report.push({after3:third,srv3,box:String(JSON.stringify(owner.evalJs('snsReadOutbox()'))).slice(0,300)});
      if(process.env.SYNC_LOG)console.log(JSON.stringify(report.slice(-2),null,1));
      assert.equal(owner.evalJs('snsReadOutbox()'),null);
    }finally{for(const a of apps)a.close();await pg.close();}
  }
  if(process.env.SYNC_LOG)console.log(JSON.stringify(report,null,1));
  console.log('PASS sync chaos: two offline tills overselling one item in three sync orders never leave negative stock, duplicates or a vanished sale; a lost reply is not sent twice');
})().catch(e=>{console.error(e);process.exitCode=1;});
