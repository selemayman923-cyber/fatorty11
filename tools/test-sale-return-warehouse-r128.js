// r128 (فحص 2.4): مرتجع البيع كان بيرجع مخزن الفاتورة بس. دلوقتي المالك أو المحاسب يختار المخزن اللي البضاعة تدخله
// (زي مرتجع الشراء). الفلوس بتفضل على فرع الفاتورة، ومجموع bq = qty، والخادم (r75) بيقبل.
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const plain=v=>JSON.parse(JSON.stringify(v));
(async()=>{const pg=await createAccountingDatabase();const apps=[];try{
  for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  await pg.exec(await fs.readFile('tools/fixtures/stock-reservations.sql.reference','utf8'));
  for(const f of ['sns-r75-stock-integrity.sql','sns-r76-supplier-finance.sql','sns-r117-cairo-date.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  const day=(await pg.query('select current_date::text d')).rows[0].d;
  const A=createShopApp(pg,ids.owner,'manager');apps.push(A);A.day(day);A.online(true);
  A.call(()=>{snsSetActivity('upholstery');db.branches=[{id:'main',name:'الرئيسي'},{id:'home',name:'مخزن البيت'}];db.settings.activeBranch='main';
    db.products=[{id:'fm',name:'فوم أصفر',unit:'لوح',qty:100,bq:{main:50,home:50},cost:130,price:150}];
    db.customers=[{id:'w',name:'ورشة الأمل',phone:'01100000001',balance:0}];
    db.cash=[{id:'open',type:'in',amount:5000,note:'رصيد أول',date:today(),acct:'cash'}];
    _rebuildCustIdx();_rebuildProdIdx();window.confirmBox=async()=>true;window.fatAskAccount=async()=>'cash';});
  await A.sync();const settle=async(app=A)=>{await app.evalJs('snsWaitForSync(CURRENT_ORG)');await app.sync();};
  const sell=(app,q)=>app.call(q=>{go('pos');cart=[{lid:uid(),pid:'fm',qty:q}];renderCart();
    const s=document.getElementById('posCustomer');s.value='w';s.dispatchEvent(new Event('change',{bubbles:true}));
    const p=document.getElementById('posPay');p.value='cash';p.dispatchEvent(new Event('change',{bubbles:true}));
    const n=db.sales.length;posCheckout();try{closeModal();}catch(_){}return db.sales.length>n?db.sales.at(-1).id:null;},q);
  const doReturn=async(app,saleId,q,warehouse)=>{
    const shown=app.call(([id,q,wh])=>{returnForm('sale',id);retLines[0].ret=q;calcRet();
      const r=document.getElementById('retReason');if(r){if(![...r.options].some(o=>o.value==='عيب'))r.add(new Option('عيب','عيب'));r.value='عيب';}
      const sel=document.getElementById('snsSaleReturnWarehouse');
      if(sel&&wh){sel.value=wh;sel.dispatchEvent(new Event('change',{bubbles:true}));}
      return sel?{options:[...sel.options].map(o=>o.textContent),selected:sel.value,hint:document.getElementById('snsSaleReturnWarehouseHint').textContent}:null;},[saleId,q,warehouse]);
    const n=app.call(()=>db.returns.length);await app.evalJs('saveReturn()');try{app.call(()=>closeModal());}catch(_){}
    return {shown,saved:app.call(()=>db.returns.length)>n,rec:plain(app.call(()=>db.returns.at(-1)))};};
  const stock=async(app=A)=>{const local=plain(app.call(()=>{const p=findProduct('fm');return {qty:p.qty,bq:p.bq};}));
    const srv=(await pg.query("select data from public.v2_records where org_id=$1 and kind='products' and local_id='fm'",[ids.mainShop])).rows[0].data;
    return {...local,server:{qty:+srv.qty,bq:srv.bq}};};

  // ١) المالك: باع 4 من الرئيسي، رجّع 2 على مخزن البيت
  const s1=sell(A,4);await settle();
  assert.deepEqual((await stock()).bq,{main:46,home:50});
  let r=await doReturn(A,s1,2,'home');await settle();
  assert.deepEqual(plain(r.shown.options),['الرئيسي','مخزن البيت']);assert.equal(r.shown.selected,'home');
  assert.match(r.shown.hint,/الفاتورة اتباعت من «الرئيسي»\. البضاعة هتدخل «مخزن البيت»/);
  assert.ok(r.saved);assert.equal(r.rec.stockReturnWarehouse,'home');assert.equal(r.rec.branch,'main','money stays on the invoice branch');
  let st=await stock();
  assert.deepEqual(st,{qty:98,bq:{main:46,home:52},server:{qty:98,bq:{main:46,home:52}}},'goods land in the home warehouse, sum of bq = qty, server agrees');
  const move=plain(A.call(id=>db.stockMoves.filter(m=>m.ref===id),r.rec.id));
  assert.equal(move.length,1);assert.equal(move[0].branch,'home');assert.equal(move[0].delta,2);assert.equal(move[0].branchBalance,52);assert.match(move[0].note,/مخزن البيت/);
  A.call(()=>go('returns'));
  assert.match(A.call(()=>document.querySelector('[data-return-warehouse]').textContent),/دخل مخزن البيت/);
  console.log('PASS owner: a sale return can go into another warehouse (home +2, main unchanged), money stays on the invoice branch, the list says where the goods went, server agrees');

  // ٢) من غير ما تغيّر حاجة: زي الأول، يرجع مخزن الفاتورة
  r=await doReturn(A,s1,1,null);await settle();
  assert.equal(r.shown.selected,'main');assert.match(r.shown.hint,/نفس مخزن الفاتورة/);
  assert.equal(r.rec.stockReturnWarehouse,undefined);
  st=await stock();assert.deepEqual(st.bq,{main:47,home:52});assert.deepEqual(st.server.bq,{main:47,home:52});
  console.log('PASS default: the return goes back to the invoice warehouse exactly as before');

  // ٣) المحاسب على الخادم
  const C=createShopApp(pg,ids.accountant,'accountant');apps.push(C);C.day(day);C.online(true);await C.evalJs('pullV2()');
  C.call(()=>{window.confirmBox=async()=>true;window.fatAskAccount=async()=>'cash';});
  const s3=sell(A,3);await settle();await C.evalJs('pullV2()');
  r=await doReturn(C,s3,3,'home');assert.ok(r.saved,'accountant saved the return');await settle(C);
  st=await stock(C);assert.deepEqual(st.bq,{main:44,home:55});assert.deepEqual(st.server.bq,{main:44,home:55},'server accepts the accountant\'s return into the other warehouse');
  await A.evalJs('pullV2()');assert.deepEqual((await stock()).bq,{main:44,home:55},'owner device sees it');
  console.log('PASS accountant: return into the other warehouse is accepted by the server, and the owner device sees the same stock');

  // ٤) محل بمخزن واحد: مفيش اختيار
  A.call(()=>{returnForm('sale',db.sales[0].id);});const one=A.call(()=>{const b=db.branches;db.branches=[b[0]];returnForm('sale',db.sales[0].id);const has=!!document.getElementById('snsSaleReturnWarehouse');db.branches=b;closeModal();return has;});
  assert.equal(one,false);console.log('PASS a shop with one warehouse sees no picker');
}finally{for(const a of apps)try{a.close();}catch(_){} await pg.close();}process.exit(0);})().catch(e=>{console.error(e);process.exit(1);});
