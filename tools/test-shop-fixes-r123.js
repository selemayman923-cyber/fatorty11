// r123 — بلاغ صاحب محل الأقمشة بالصور (25 ديسمبر):
// 1) «بيعمل خصم من نفسه / من مزاجه»: مستوى «بلاتيني» كان بيخصم 5% لوحده، وكان بيتحسب من مشتريات آجل لسه ماتدفعتش
//    (عميل عليه 51 ألف كان بياخد أعلى مستوى). دلوقتي المستوى من المدفوع بس، والخصم بزرار، وبيرجع لوحده بعد الفاتورة.
// 2) «بيبيع بالكيلو مش بالجرام» + «أحدد اللون منين»: الوزن بالكيلو (أو جرام)، وخانة لون بتتكتب جنب الصنف في الفاتورة.
// 3) «عملت 3 فواتير ظهر 2»: الفاتورة التالتة على «مخزن البيت» — القائمة بتقول فيه فاتورة في مخزن تاني وتعرضها بضغطة.
// 4) «مش بيعدل في الفاتورة»: الرسالة بتقول السبب بالظبط والحل.
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const plain=v=>JSON.parse(JSON.stringify(v));const r2=v=>Math.round(v*100)/100+0;
(async()=>{const pg=await createAccountingDatabase();const apps=[];try{
  for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  await pg.exec(await fs.readFile('tools/fixtures/stock-reservations.sql.reference','utf8'));
  for(const f of ['sns-r75-stock-integrity.sql','sns-r76-supplier-finance.sql','sns-r117-cairo-date.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  const day=(await pg.query('select current_date::text d')).rows[0].d;
  const owner=createShopApp(pg,ids.owner,'manager');apps.push(owner);owner.day(day);owner.online(true);
  owner.call(day=>{snsSetActivity('upholstery');db.branches=[{id:'main',name:'الفرع الرئيسي'},{id:'home',name:'مخزن البيت'}];db.settings.activeBranch='main';
    const p=(id,name,unit,qty,cost,price,extra={})=>({id,name,unit,qty,bq:{main:qty,home:0},cost,price,...extra});
    db.products=[p('gl','غرا','علبة',5000,45,70),p('zh','الذهبيه وزن','كجم',320.5,144,165,{cat:'إسفنج',byWeight:true,cartonKg:518.5,weightPresets:[250,500,1000]}),
      p('zp','سوستة','قطعة',300,3,8,{variants:[{name:'توب 25 متر',extra:0}]})];
    db.customers=[{id:'paid',name:'عميل دافع',phone:'01100000001',balance:0},{id:'owes',name:'عبدالرحمن',phone:'01100000002',balance:0}];
    db.cash=[{id:'open',type:'in',amount:100000,desc:'رصيد أول',date:today(),acct:'cash'}];
    db.settings.loyTiersCfg={on:true,months:12,tiers:[{key:'bronze',name:'برونزي',min:0,disc:0,mult:1,icon:'🥉',color:'#b45309'},{key:'platinum',name:'بلاتيني',min:50000,disc:5,mult:2,icon:'💎',color:'#7c3aed'}]};
    _rebuildCustIdx();_rebuildProdIdx();window.confirmBox=async()=>true;window.fatAskAccount=async()=>'cash';window.promptBox=async()=>'';
    try{localStorage.removeItem('snsWeightUnit');}catch(_){}},day);
  await owner.sync();
  const sync=async()=>{await owner.evalJs('snsWaitForSync(CURRENT_ORG)');await owner.sync();};
  const toast=()=>owner.call(()=>document.getElementById('toast')?.textContent||'');
  const pick=(customer,lines,pay)=>owner.call(([customer,lines,pay])=>{go('pos');cart=[];
    for(const [pid,q] of lines){posTap(pid);cart.at(-1).qty=q;}renderCart();
    const s=document.getElementById('posCustomer');s.value=customer;s.dispatchEvent(new Event('change',{bubbles:true}));
    const p=document.getElementById('posPay');p.value=pay;p.dispatchEvent(new Event('change',{bubbles:true}));},[customer,lines,pay]);
  const checkout=()=>owner.call(()=>{const n=db.sales.length;posCheckout();try{closeModal();}catch(_){}return db.sales.length>n?db.sales.at(-1):null;});

  // ── ١) المستوى من المدفوع بس، والخصم بزرار ──
  // عميل دفع 60 ألف كاش، وعميل اشترى 60 ألف آجل ولسه مادفعش
  pick('paid',[['gl',860]],'cash');assert.equal(r2(checkout().total),60200);await sync();
  pick('owes',[['gl',860]],'credit');const credit=checkout();assert.equal(r2(credit.dueAmount),60200);await sync();
  const tiers=plain(owner.call(()=>({paid:fatCustTier('paid').tier.key,owes:fatCustTier('owes').tier.key,owesSpend:fatCustTier('owes').spend})));
  assert.deepEqual(tiers,{paid:'platinum',owes:'bronze',owesSpend:0},'a customer who has not paid does not climb tiers');
  pick('paid',[['gl',10]],'cash');
  let t=plain(owner.call(()=>{const c=posCalc();return {sub:c.sub,disc:c.disc,total:c.total,button:document.querySelector('[data-tier-disc]')?.textContent.trim()};}));
  assert.equal(t.disc,0,'no discount on its own');assert.equal(t.total,700);assert.match(t.button,/طبّق خصم 5%/);
  owner.call(()=>document.querySelector('[data-tier-disc]').click());
  t=plain(owner.call(()=>({disc:posCalc().disc,total:posCalc().total,state:document.querySelector('[data-tier-disc]')?.dataset.tierDisc})));
  assert.deepEqual(t,{disc:35,total:665,state:'on'},'5% only after pressing the button');
  const withTier=checkout();assert.equal(r2(withTier.total),665);await sync();
  pick('paid',[['gl',10]],'cash');
  assert.equal(owner.call(()=>posCalc().disc),0,'the next invoice starts without the tier discount');
  owner.call(()=>{cart=[];renderCart();});
  console.log('PASS loyalty tier counts paid money only (a customer owing 60,200 stays bronze), the 5% is a button the cashier presses, and it resets after the invoice');

  // ── ٢) الوزن بالكيلو، واللون ──
  owner.call(()=>{go('pos');cart=[];posTap('zh');});
  let w=plain(owner.call(()=>({unit:document.getElementById('pickWeightUnit').value,value:document.getElementById('pickGrams').value,presets:[...document.querySelectorAll('.modal-b button')].filter(b=>/كجم|جم/.test(b.textContent)).map(b=>b.textContent.trim()),
    hint:document.querySelector('#customPriceField small')?.textContent||'',color:!!document.getElementById('pickColor')})));
  assert.equal(w.unit,'kg','a kilo item opens in kilos');assert.equal(w.value,'0','items sold in cartons start at 0 loose kilos (as before)');assert.ok(w.color,'colour field');
  assert.doesNotMatch(w.hint,/اللون/,'no talk of a colour surcharge when the item has no colours');
  owner.call(()=>{const g=document.getElementById('pickGrams');g.value='12.5';g.dispatchEvent(new Event('input',{bubbles:true}));
    const c=document.getElementById('pickColor');c.value='  أزرق ';c.dispatchEvent(new Event('input',{bubbles:true}));});
  assert.match(owner.call(()=>document.getElementById('pickInfo').textContent),/12\.5كجم[\s\S]*2,062\.50|2٬062\.50|2062\.5/);
  owner.call(()=>{const u=document.getElementById('pickWeightUnit');u.value='g';snsPickWeightUnit(u);});
  assert.equal(owner.call(()=>document.getElementById('pickGrams').value),'12500','switching to grams converts the number');
  owner.call(()=>{const u=document.getElementById('pickWeightUnit');u.value='kg';snsPickWeightUnit(u);});
  assert.equal(owner.call(()=>document.getElementById('pickGrams').value),'12.5');
  assert.deepEqual(w.presets,['1 كجم','5 كجم','10 كجم','25 كجم'],'quick weights in kilos');owner.call(()=>snsPickWeightPreset(500));assert.equal(owner.call(()=>document.getElementById('pickGrams').value),'0.5','quick weights follow the unit');
  owner.call(()=>{const g=document.getElementById('pickGrams');g.value='12.5';g.dispatchEvent(new Event('input',{bubbles:true}));pickerConfirm();});
  w=plain(owner.call(()=>({qty:cart[0].qty,label:cart[0].label,color:cart[0].color,total:posCalc().total})));
  assert.deepEqual(w,{qty:12.5,label:'الذهبيه وزن — لون أزرق (12.5كجم)',color:'أزرق',total:2062.5});
  owner.call(()=>openItemPicker('zh',cart[0].lid));
  assert.deepEqual(plain(owner.call(()=>[document.getElementById('pickGrams').value,document.getElementById('pickColor').value])),['12.5','أزرق'],'editing the line keeps kilos and colour');
  owner.call(()=>closeModal());
  owner.call(()=>{const p=document.getElementById('posPay');p.value='cash';p.dispatchEvent(new Event('change',{bubbles:true}));});
  const zh=checkout();assert.ok(zh);await sync();
  assert.equal(zh.items[0].color,'أزرق');assert.match(zh.items[0].name,/لون أزرق/);
  assert.equal(owner.call(()=>+findProduct('zh').qty.toFixed(3)),308,'320.5 − 12.5 kg');
  const srv=(await pg.query("select data from public.v2_records where org_id=$1 and kind='products' and local_id='zh'",[ids.mainShop])).rows[0].data;
  assert.equal(+(+srv.qty).toFixed(3),308,'server stock in kilos');
  // جهاز اتعود على الجرام: الاختيار بيتفتكر
  owner.call(()=>{go('pos');cart=[];posTap('zh');const u=document.getElementById('pickWeightUnit');u.value='g';snsPickWeightUnit(u);closeModal();posTap('zh');});
  assert.equal(owner.call(()=>document.getElementById('pickWeightUnit').value),'g','the device remembers grams');
  owner.call(()=>{closeModal();localStorage.removeItem('snsWeightUnit');});
  // صنف ليه ألوان (متغيرات) بيفضل على أزرار الألوان بتاعته
  owner.call(()=>{posTap('zp');});
  assert.deepEqual(plain(owner.call(()=>[!!document.getElementById('pickVars'),!!document.getElementById('pickColor')])),[true,false]);
  owner.call(()=>closeModal());
  console.log('PASS weight is entered in kilos (grams optional, remembered per device), quick weights follow the unit, and an optional colour goes next to the item on the invoice; stock drops by the kilos sold on the device and the server');

  // ── ٣) فاتورة شراء في مخزن تاني ──
  owner.call(()=>{db.suppliers=[{id:'s1',name:'رافت لبن',phone:'',balance:0}];
    const pur=(id,no,branch,total)=>({id,no,date:today(),supplierId:'s1',supplierName:'رافت لبن',branch,total,paidAmount:total,dueAmount:0,items:[]});
    db.purchases.push(pur('p30',30,'main',45305.52),pur('p31',31,'main',109569.71),pur('p32',32,'home',75613.85));
    db.settings.activeBranch='main';go('purchases');
    const q=document.getElementById('purchasesSearch');q.value='راف';q.dispatchEvent(new Event('input',{bubbles:true}));});
  let list=plain(owner.call(()=>({rows:[...document.querySelectorAll('#purchasesTbl tbody tr')].map(r=>r.querySelector('.sns-i-no').textContent.trim()),notice:document.querySelector('[data-branch-notice]')?.textContent.replace(/\s+/g,' ').trim()||''})));
  assert.equal(list.rows.length,2);assert.match(list.notice,/فيه 1 فاتورة مطابقة في «مخزن البيت» مش ظاهرة لأنك واقف على «الفرع الرئيسي»/);
  owner.call(()=>document.querySelector('[data-branch-notice] button').click());
  list=plain(owner.call(()=>({rows:[...document.querySelectorAll('#purchasesTbl tbody tr')].map(r=>r.querySelector('.sns-i-party').textContent.replace(/\s+/g,' ').trim()),total:document.querySelector('#snsInvoiceListTotals .val').textContent})));
  assert.equal(list.rows.length,3,'all three invoices');assert.ok(list.rows.some(r=>/مخزن البيت/.test(r)),'warehouse tag');
  assert.match(list.total,/230,489\.08|230٬489\.08/);
  owner.call(()=>document.querySelector('[data-branch-notice] button').click());
  assert.equal(owner.call(()=>document.querySelectorAll('#purchasesTbl tbody tr').length),2,'back to the current warehouse');
  owner.call(()=>{db.purchases=db.purchases.filter(p=>!['p30','p31','p32'].includes(p.id));});
  console.log('PASS a purchase invoice saved to another warehouse is no longer silently hidden: the list says how many and where, and shows every warehouse with a tag in one press');

  // ── ٤) سبب منع التعديل ──
  pick('owes',[['gl',2]],'credit');
  owner.call(()=>{cart.push({lid:'zpline',pid:'zp',qty:3,price:8,variant:'توب 25 متر',label:'سوستة — توب 25 متر'});renderCart();});
  const s56=checkout();assert.ok(s56);await sync();
  owner.call(id=>{db.cash.push({id:'col1',type:'in',amount:10,desc:'تحصيل',date:today(),acct:'cash',ref:id,invoicePayment:true});},s56.id);
  const reasons=plain(owner.call(id=>snsSaleCorrectionBlockers(db.sales.find(s=>s.id===id)),s56.id));
  assert.ok(reasons.some(r=>/اتحصّل منها مبلغ بعد البيع/.test(r)),'linked collection');
  assert.ok(reasons.some(r=>/فيها صنف بنوع[\s\S]*«سوستة — توب 25 متر»/.test(r)),'names the variant item');
  owner.call(()=>{db.cash=db.cash.filter(m=>m.id!=='col1');});await sync();
  owner.call(id=>{db.cash.push({id:'col1',type:'in',amount:10,desc:'تحصيل',date:today(),acct:'cash',ref:id,invoicePayment:true});},s56.id);
  const msg=owner.call(id=>snsSaleCorrectionBlockers(db.sales.find(s=>s.id===id)).length?snsSaleCorrectionIssue(db.sales.find(s=>s.id===id)):'',s56.id);
  assert.match(msg,/مايتعدلش فيها مباشرة لأن: .*اتحصّل منها مبلغ.*الحل: .*مرتجع/);
  owner.call(()=>{db.cash=db.cash.filter(m=>m.id!=='col1');});
  console.log('PASS «this invoice cannot be edited» now names each reason (money collected later, a variant item by name) and the way to fix it with a return');
}finally{for(const a of apps)try{a.close();}catch(_){} await pg.close();}process.exit(0);})().catch(e=>{console.error(e);process.exit(1);});
