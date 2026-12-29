// r118 — خريطة #16 «المورد بعت إشعار خصم بعد الفاتورة» على خادم حقيقي (PGlite).
// «تصحيح السعر بعد البيع» مسار ضيق (صنف واحد بالقطعة)؛ فاتورة قماش فيها صنفين كانت بترفض من غير ما تقول يروح فين.
// دلوقتي الرسالة بتدلّه على «⚖️ تصفية / تسوية الحساب» ← «خصم من المورد»، والاختبار بيمشي المسار ده للآخر.
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const plain=v=>JSON.parse(JSON.stringify(v));const r2=v=>Math.round(v*100)/100+0;
(async()=>{
  const pg=await createAccountingDatabase();const apps=[];
  try{
    for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
    await pg.exec(await fs.readFile('tools/fixtures/stock-reservations.sql.reference','utf8'));
    await pg.exec(await fs.readFile('supabase/sns-r75-stock-integrity.sql','utf8'));
    await pg.exec(await fs.readFile('supabase/sns-r76-supplier-finance.sql','utf8'));
    await pg.exec(await fs.readFile('supabase/sns-r117-cairo-date.sql','utf8'));
    const o=createShopApp(pg,ids.owner,'manager');apps.push(o);o.day((await pg.query('select current_date::text d')).rows[0].d);o.online(true);
    const wait=async()=>{await o.evalJs('snsWaitForSync(CURRENT_ORG)');await o.sync();};
    o.call(()=>{snsSetActivity('upholstery');db.branches=[{id:'main',name:'الفرع الرئيسي'}];db.settings.activeBranch='main';
      db.products=[{id:'r1',name:'قطيفة ملكي',cat:'أقمشة',unit:'متر',qty:0,bq:{main:0},cost:80,price:140,upholstery:{kind:'fabric',roll:'T-7'}},
        {id:'gl',name:'غرا تنجيد',unit:'علبة',qty:0,bq:{main:0},cost:45,price:70}];
      db.suppliers=[{id:'s1',name:'مصنع المحلة',phone:'01200000001',balance:0}];db.cash=[{id:'open',type:'in',amount:20000,desc:'رصيد أول',date:today(),acct:'cash'}];
      _rebuildProdIdx();window.confirmBox=async()=>true;window.fatAskAccount=async()=>'cash';});
    await o.sync();
    await o.evalJs(`(async()=>{go('purchases');invoiceForm('purchase',null,'s1');invLines=[{pid:'r1',qty:50,price:80},{pid:'gl',qty:10,price:45}];renderInvLines();calcInv();
      const pm=document.getElementById('inv_pm');if(pm){pm.value='credit';pm.dispatchEvent(new Event('change',{bubbles:true}));}await saveInvoice();try{closeModal();}catch(_){}})()`);
    await wait();
    const inv=plain(o.call(()=>db.purchases.at(-1)));assert.equal(inv.total,4450);assert.equal(o.call(()=>findSupplier('s1').balance),4450);
    const tb=()=>o.call(()=>{const t=fatTrialBalance('','');return r2((t.totalDebit||0)-(t.totalCredit||0));});const tb0=tb();
    // تصحيح السعر على فاتورة صنفين: الرسالة بتقول يروح فين
    o.call(id=>snsOpenReceiptPrice(id),inv.id);
    const msg=o.call(()=>document.getElementById('toast').textContent);
    assert.match(msg,/تصفية \/ تسوية الحساب/);assert.match(msg,/خصم من المورد/);
    // يمشي المسار: إشعار خصم 250 من المورد
    o.call(()=>{snsSettleAccount('suppliers','s1');const f=document.querySelector('[data-settle-account]');if(f.elements.nature)f.elements.nature.value='real';f.elements.mode.value='discount';f.elements.mode.dispatchEvent(new Event('change',{bubbles:true}));
      f.elements.amount.value='250';f.elements.reason.value='إشعار خصم المورد رقم 55 (فرق سعر القطيفة)';f.dispatchEvent(new Event('input',{bubbles:true}));});
    await o.evalJs("snsSaveSettleAccount(document.querySelector('[data-settle-account]'))");await wait();
    assert.match(o.call(()=>document.getElementById('toast').textContent),/اتسجلت التسوية/);
    const sup=o.call(()=>{const s=findSupplier('s1');return [s.balance,r2(-snsPartyStatementRows('supplier',s).reduce((a,x)=>a+(+x.debit||0)-(+x.credit||0),0))];});
    assert.deepEqual(plain(sup),[4200,4200]);
    assert.equal(+(await pg.query("select data->>'balance' b from public.v2_records where org_id=$1 and kind='suppliers' and local_id='s1'",[ids.mainShop])).rows[0].b,4200);
    assert.equal(tb(),tb0,'books stay balanced');
    assert.ok(o.call(()=>snsPartyStatementRows('supplier',findSupplier('s1')).some(r=>/تسوية رصيد/.test(r.desc)&&r.debit===250)),'the note shows in the statement');
    console.log('PASS supplier credit note after a 2-item fabric invoice: «تصحيح السعر» points to «⚖️ تصفية» ← «خصم من المورد»; posting 250 there leaves 4200 (device = statement = server), books balanced');
    for(const a of apps)assert.deepEqual(a.errors,[]);
  }finally{for(const a of apps)try{a.close();}catch(_){}}
})().catch(e=>{console.error(e);process.exit(1);});
