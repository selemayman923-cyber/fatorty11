// r117 — خريطة العمليات #12: «يدمج ورشتين اتسجلوا مرتين». على خادم حقيقي (PGlite).
// قبل r117: «ورشة الأمل» و«ورشة الامل» ماكانوش بيتلاقوا مكررين، وورشتين بنفس الاسم وتليفونين مختلفين كانوا بيندمجوا لوحدهم.
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const plain=v=>JSON.parse(JSON.stringify(v));
(async()=>{
  const pg=await createAccountingDatabase();const apps=[];
  try{
    for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
    await pg.exec(await fs.readFile('tools/fixtures/stock-reservations.sql.reference','utf8'));
    await pg.exec(await fs.readFile('supabase/sns-r75-stock-integrity.sql','utf8'));
    await pg.exec(await fs.readFile('supabase/sns-r76-supplier-finance.sql','utf8'));
    const serverDay=(await pg.query('select current_date::text as d')).rows[0].d;
    const owner=createShopApp(pg,ids.owner,'manager');apps.push(owner);owner.day(serverDay);owner.online(true);
    owner.call(()=>{snsSetActivity('upholstery');db.branches=[{id:'main',name:'الفرع الرئيسي'}];db.settings.activeBranch='main';
      db.products=[{id:'r1',name:'قطيفة',unit:'متر',qty:100,bq:{main:100},cost:80,price:140}];
      db.customers=[{id:'w1',name:'ورشة الأمل',phone:'01100000001',balance:0},{id:'w2',name:'ورشه الامل',phone:'',balance:0},
        {id:'m1',name:'ورشة محمد',phone:'01000000001',balance:0},{id:'m2',name:'ورشة محمد',phone:'01000000002',balance:0}];
      db.cash=[];_rebuildCustIdx();_rebuildProdIdx();window.confirmBox=async()=>true;});
    await owner.sync();
    for(const [cid,q] of [['w1',2],['w2',3],['m1',1],['m2',1]]){
      owner.call(([cid,q])=>{const c=findCustomer(cid);db.sales.push({id:'s-'+cid,no:db.sales.length+1,date:today(),customerId:cid,customerName:c.name,
        items:[{pid:'r1',name:'قطيفة',qty:q,price:140,cost:80}],subtotal:q*140,total:q*140,paid:0,dueAmount:q*140,payType:'credit',branch:'main'});
        c.balance=r2((+c.balance||0)+q*140);const p=findProduct('r1');p.qty-=q;p.bq.main-=q;},[cid,q]);
      await owner.sync();
    }
    const tb=()=>owner.call(()=>JSON.stringify(fatTrialBalance('','')));const tbBefore=tb();
    // كاشير: الزرار بيقول «للمالك بس» ومابيغيّرش حاجة
    owner.call(()=>{window.__role=db.settings.role;CURRENT_ROLE='cashier';db.settings.role='cashier';});
    await owner.evalJs("fatDedupeParties('customers')");
    assert.match(owner.call(()=>document.getElementById('toast').textContent),/للمالك بس/);
    assert.equal(owner.call(()=>db.customers.length),4);
    owner.call(()=>{CURRENT_ROLE='manager';db.settings.role=window.__role||'manager';});
    console.log('PASS a cashier pressing «دمج المكرر» is told it is owner-only and nothing changes');

    const asked=[];owner.call(()=>{window.confirmBox=async m=>{window.__asked=m;return true;};});
    await owner.evalJs("fatDedupeParties('customers')");await owner.sync();
    const msg=owner.call(()=>window.__asked);
    assert.match(msg,/ورشة الأمل \(رصيد 280\.00\) \+ ورشه الامل \(رصيد 420\.00\)/,msg);
    assert.match(msg,/تليفوناتهم مختلفة[\s\S]*ورشة محمد \(01000000001\) \/ ورشة محمد \(01000000002\)/,msg);
    const st=plain(owner.call(()=>{const stmt=c=>r2(snsPartyStatementRows('customer',c).reduce((s,r)=>s+(+r.debit||0)-(+r.credit||0),0));
      return {cust:db.customers.map(c=>[c.id,c.balance,stmt(c)]),sales:db.sales.map(s=>s.customerId)};}));
    assert.deepEqual(st.cust,[['w1',700,700],['m1',140,140],['m2',140,140]],JSON.stringify(st));
    assert.deepEqual(st.sales,['w1','w1','m1','m2']);assert.equal(tb(),tbBefore,'merging must not change the books');
    const srv=plain((await pg.query("select local_id,(data->>'balance')::numeric b from public.v2_records where org_id=$1 and kind='customers' order by local_id",[ids.mainShop])).rows);
    assert.deepEqual(srv.map(r=>[r.local_id,+r.b]),[['m1',140],['m2',140],['w1',700]],JSON.stringify(srv));
    const srvSales=plain((await pg.query("select data->>'customerId' c from public.v2_records where org_id=$1 and kind='sales' order by local_id",[ids.mainShop])).rows).map(r=>r.c);
    assert.deepEqual(srvSales,['m1','m2','w1','w1']);
    console.log('PASS «ورشة الأمل» + «ورشه الامل» merge into one workshop owing 700 (statement 700, server 700, both invoices moved); two «ورشة محمد» with different phones stay apart and are listed');

    // إضافة عميل جديد بإملاء تاني لنفس الاسم بتنبّه
    const d=owner.call(()=>{const r=fatDupCheck(db.customers,'ورشه الأمل','');return r.byName&&r.byName.id;});
    assert.equal(d,'w1');
    console.log('PASS adding «ورشه الأمل» again warns that «ورشة الأمل» already exists');
  }finally{for(const a of apps)try{a.close();}catch(_){}}
})().catch(e=>{console.error(e);process.exit(1);});
