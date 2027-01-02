// r183 (التقوى 2/1 «العملية تمت عليه بس مجابش انه عليه قديم»): فاتورة نقدي لعميل عليه رصيد قديم
// لازم تطبع «الرصيد السابق على العميل» و«إجمالي المستحق بعد الفاتورة»، من غير شروط الآجل.
// وعميل رصيده صفر بفاتورة نقدي: مفيش جزء حساب خالص (زي الأول).
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const plain=v=>JSON.parse(JSON.stringify(v));
(async()=>{const pg=await createAccountingDatabase();let M;try{
  for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  await pg.exec(await fs.readFile('tools/fixtures/stock-reservations.sql.reference','utf8'));
  for(const f of ['sns-r75-stock-integrity.sql','sns-r76-supplier-finance.sql','sns-r117-cairo-date.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  const day=(await pg.query('select current_date::text d')).rows[0].d;
  M=createShopApp(pg,ids.owner,'manager');M.day(day);M.online(true);
  M.call(()=>{snsSetActivity('upholstery');db.branches=[{id:'main',name:'الرئيسي'}];db.settings.activeBranch='main';
    db.products=[{id:'fm',name:'فوم أصفر',unit:'لوح',qty:100,bq:{main:100},cost:130,price:150}];
    db.customers=[{id:'mr',name:'المعرض',phone:'01100000009',balance:0},{id:'zero',name:'زبون جديد',phone:'01100000008',balance:0}];db.banks=[];
    db.cash=[{id:'open',type:'in',amount:5000,note:'رصيد أول',date:today(),acct:'cash'}];
    _rebuildCustIdx();_rebuildProdIdx();window.confirmBox=async()=>true;window.fatAskAccount=async()=>'cash';window.printThermal=()=>{};});
  await M.sync();const settle=async()=>{await M.evalJs('snsWaitForSync(CURRENT_ORG)');await M.sync();};
  const sell=(cust,q,pay)=>M.call(([cust,q,pay])=>{go('pos');cart=[{lid:uid(),pid:'fm',qty:q}];renderCart();
    const s=document.getElementById('posCustomer');s.value=cust;s.dispatchEvent(new Event('change',{bubbles:true}));
    const p=document.getElementById('posPay');p.value=pay;p.dispatchEvent(new Event('change',{bubbles:true}));
    const n=db.sales.length;posCheckout();try{closeModal();}catch(_){}return db.sales.length>n?db.sales.at(-1).id:null;},[cust,q,pay]);
  // المعرض عليه 7,535 قديم (فاتورة آجل)
  const old=sell('mr',50,'credit');assert.ok(old);await settle();
  assert.equal(M.call(()=>findCustomer('mr').balance),7500);
  // فاتورة نقدي 1,500 مدفوعة بالكامل
  const cash=sell('mr',10,'cash');assert.ok(cash,'cash sale saved');await settle();
  const rec=plain(M.call(id=>{const s=db.sales.find(x=>x.id===id);return {due:s.dueAmount,before:s.balanceBefore,after:s.balanceAfter};},cash));
  assert.deepEqual(rec,{due:0,before:7500,after:7500},'the cash invoice keeps the old balance it was sold on');
  assert.equal(M.call(()=>findCustomer('mr').balance),7500,'balance unchanged by a paid cash invoice');
  const a4=M.call(id=>snsCreditDocHtml(db.sales.find(x=>x.id===id)),cash);
  assert.match(a4,/الرصيد السابق على العميل/,'A4 invoice shows the old balance');
  assert.match(a4,/إجمالي المستحق على العميل بعد الفاتورة/);
  assert.match(a4,/7,500|7500/);
  assert.match(a4,/فاتورة نقدي — حساب العميل/);
  assert.doesNotMatch(a4,/sns-credit-terms/,'no credit terms on a cash invoice');
  const th=M.call(id=>snsCreditThermalHtml(db.sales.find(x=>x.id===id)),cash);
  assert.match(th,/الرصيد السابق/,'receipt shows the old balance');assert.match(th,/إجمالي المستحق/);
  const srv=(await pg.query("select data from v2_records where kind='sales' and local_id=$1",[cash])).rows[0].data;
  assert.equal(+srv.balanceBefore,7500,'server keeps it too');
  // زبون رصيده صفر: مفيش جزء حساب
  const z=sell('zero',1,'cash');assert.ok(z);await settle();
  assert.equal(M.call(id=>snsCreditDocHtml(db.sales.find(x=>x.id===id)),z),'','zero-balance cash invoice prints as before');
  console.log('PASS a paid cash invoice to a customer who owes from before prints «الرصيد السابق» and the total owed (A4 and receipt, saved on the server), with no credit terms; a zero-balance customer prints as before');
}finally{try{M&&M.close();}catch(_){} await pg.close();}process.exit(0);})().catch(e=>{console.error(e);process.exit(1);});
