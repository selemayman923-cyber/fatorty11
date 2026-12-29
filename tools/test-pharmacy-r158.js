// r158 (فحص يوم الصيدلية): زرار «+علبة» في سطر الفاتورة للصنف اللي بيتشترى بالعلبة ويتباع بالشريط،
// و«المادة الفعالة»: لو الصنف خلص البرنامج بيقترح بدائل موجودة بنفس المادة.
const assert=require('node:assert/strict');const fs=require('node:fs/promises');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const plain=v=>JSON.parse(JSON.stringify(v));const tick=(ms=40)=>new Promise(r=>setTimeout(r,ms));
(async()=>{const pg=await createAccountingDatabase();
  for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  await pg.exec(await fs.readFile('tools/fixtures/stock-reservations.sql.reference','utf8'));
  for(const f of ['sns-r75-stock-integrity.sql','sns-r76-supplier-finance.sql','sns-r117-cairo-date.sql','sns-r82-warehouse-availability.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  const day=(await pg.query('select current_date::text d')).rows[0].d;
  const A=createShopApp(pg,ids.owner,'manager');A.day(day);A.online(true);
  A.call(()=>{window.confirmBox=async()=>true;window.printThermal=()=>{};snsSetActivity('pharmacy');Object.assign(db.settings,{vat:0,cashierMustShift:false});
    db.products=[{id:'pan',name:'بنادول إكسترا',unit:'شريط',unitFactor:3,buyUnit:'علبة',qty:30,bq:{main:30},cost:10,price:15},
      {id:'cet',name:'سيتال 500',unit:'علبة',qty:0,bq:{main:0},cost:12,price:18},{id:'abi',name:'أبيمول 500',unit:'علبة',qty:7,bq:{main:7},cost:9,price:14},{id:'vit',name:'فيتامين سي',unit:'علبة',qty:20,bq:{main:20},cost:30,price:45}];_rebuildProdIdx();});
  await A.evalJs('snsWaitForSync(CURRENT_ORG)');await A.sync();
  // المالك بيكتب المادة الفعالة من بطاقة الصنف
  for(const [id,g] of [['cet','باراسيتامول 500'],['abi','باراسيتامول 500']]){A.call(id=>productForm(id),id);await tick(20);
    assert.ok(A.call(()=>!!document.getElementById('f_generic')),'pharmacy item form must have the active ingredient field');
    A.call(g=>{document.getElementById('f_generic').value=g;},g);await A.evalJs(`saveProduct('${id}')`);try{A.call(()=>closeModal());}catch(_){}}
  assert.equal(A.call(()=>findProduct('cet').generic),'باراسيتامول 500');
  // سيتال خلص: الضغط عليه بيطلع البدائل
  const alt=plain(A.call(()=>{go('pos');cart=[];posTap('cet');const m=document.getElementById('modal');const out={title:m?.querySelector('h3')?.textContent||'',items:[...(m?.querySelectorAll('[data-pid]')||[])].map(b=>b.dataset.pid)};
    m?.querySelector('[data-pid="abi"]')?.click();return {...out,cart:cart.map(l=>[l.pid,l.qty])};}));
  assert.match(alt.title,/بدائل/);assert.deepEqual(alt.items,['abi']);assert.deepEqual(alt.cart,[['abi',1]],'picking the alternative adds it');
  // صنف خلص من غير مادة فعالة: مفيش نافذة بدائل
  assert.equal(A.call(()=>{closeModal();findProduct('vit').qty=0;findProduct('vit').bq={main:0};posTap('vit');const open=!!document.querySelector('#modalBg.open');const t=open?(document.getElementById('modal')?.textContent||''):'';return /بدائل:/.test(t)?t.slice(0,300):false;}),false);
  A.call(()=>{try{closeModal();}catch(_){}findProduct('vit').qty=20;findProduct('vit').bq={main:20};});
  // زرار «+علبة»: شريط واحد + علبة = 4 شرايط
  const pk=plain(A.call(()=>{go('pos');cart=[];posTap('pan');renderCart();const b=document.querySelector('.sns-pack-btn');const label=b?.textContent||'';b?.click();return {label,qty:cart.find(l=>l.pid==='pan')?.qty,other:!!document.querySelectorAll('.sns-pack-btn')[1]};}));
  assert.deepEqual(pk,{label:'+علبة',qty:4,other:false});
  // صنف من غير وحدة شراء أكبر: مفيش الزرار
  assert.equal(A.call(()=>{cart=[];posTap('vit');renderCart();return document.querySelectorAll('.sns-pack-btn').length;}),0);
  // نشاط تاني: مفيش خانة المادة الفعالة
  A.call(()=>{snsSetActivity('supermarket');productForm('vit');});await tick(20);assert.equal(A.call(()=>!!document.getElementById('f_generic')),false);
  assert.deepEqual(A.errors||[],[]);
  console.log('PASS r158 pharmacy: «+علبة» on the sale line adds a whole box of strips, the owner records the active ingredient, an out-of-stock item offers in-stock alternatives with the same ingredient');
  process.exit(0);
})().catch(e=>{console.error(e);process.exit(1);});
