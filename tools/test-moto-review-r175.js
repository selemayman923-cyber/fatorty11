// r175: مراجعة نشاط «قطع غيار الموتوسيكلات والتكاتك» زي ما صاحب المحل هيستخدمه:
// اسم النشاط صح، رفع الأصناف بأعمدة قطع الغيار (رقم القطعة بيبقى الكود لو مفيش كود)، رقم القطعة في قايمة الأصناف والفاتورة،
// بحث «توك توك» و«أصلي»، وبطاقة الصنف من غير حقول الأدوية والأجهزة.
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const tick=(ms=40)=>new Promise(r=>setTimeout(r,ms));const J=v=>JSON.parse(JSON.stringify(v??null));
(async()=>{const pg=await createAccountingDatabase();
  for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  const day=(await pg.query('select current_date::text d')).rows[0].d;
  const A=createShopApp(pg,ids.owner,'manager');A.day(day);A.online(true);
  // 1) اسم النشاط
  const nm=J(A.call(()=>{snsSetActivity('autoparts',{industryKey:'moto_parts'});db.branches=[{id:'main',name:'الفرع الرئيسي'}];db.settings.activeBranch='main';Object.assign(db.settings,{vat:0,cashierMustShift:false});
    window.confirmBox=async()=>true;window.fatAskAccount=async()=>'cash';
    db.products=[{id:'old',name:'بوجيه قديم',cat:'كهرباء وإضاءة',unit:'قطعة',qty:3,bq:{main:3},cost:40,price:60,partNo:'C7HSA'}];_rebuildProdIdx();
    return [db.settings.businessTypeName,snsBizTypeName(db.settings.bizProfile),snsImportFields('products').map(f=>f.key).filter(k=>['partNo','fits','grade','generic','wholesale'].includes(k))];}));
  assert.deepEqual(nm,['قطع غيار الموتوسيكلات والتكاتك','قطع غيار الموتوسيكلات والتكاتك',['partNo','fits','grade','generic','wholesale']]);
  // أقسام مالهاش علاقة بقطع الغيار مستخبية من الأول، والأساسية موجودة، والمالك يقدر يرجّع أي قسم
  const sec=J(A.call(()=>{const h=db.settings.hiddenSections||[];return {hidden:['drivers','currency','production','batches','loyalty','budget','fixedAssets'].every(v=>h.includes(v)),
    kept:['products','customers','suppliers','purchases','returns','warranties','quotes','reports'].filter(v=>h.includes(v)),hiddenNow:userHidesView('drivers'),
    tiers:(()=>{go('pos');renderPriceTier();return document.getElementById('posPriceTierRow')?.textContent.replace(/\s+/g,' ')||'';})()};}));
  assert.equal(sec.hidden,true);assert.deepEqual(sec.kept,[]);assert.equal(sec.hiddenNow,true);assert.doesNotMatch(sec.tiers,/أونلاين/);assert.match(sec.tiers,/ميكانيكي/);
  const nav=J(A.call(()=>{renderNav();const a=document.createElement('a');a.dataset.view='costCenters';a.textContent='مراكز التكلفة';document.getElementById('nav')?.appendChild(a);
    const shown=getComputedStyle(a).display!=='none';a.remove();go('settings');const t=document.body.innerHTML.includes("fatToggleSection('costCenters'")||(typeof fatSectionsCustomizer==='function');return {shown};}));
  assert.equal(nav.shown,false,'an add-on menu entry of a hidden section is hidden');
  A.call(()=>fatToggleSection('drivers',true));assert.equal(A.call(()=>(db.settings.hiddenSections||[]).includes('drivers')),false,'owner can bring a section back');
  A.call(()=>snsSetActivity('autoparts',{industryKey:'moto_parts'}));assert.equal(A.call(()=>(db.settings.hiddenSections||[]).includes('drivers')),false,'re-saving the same activity keeps the owner choice');
  await A.sync();const settle=async()=>{await A.evalJs('snsWaitForSync(CURRENT_ORG)');await A.sync();};
  // 2) رفع ملف بأعمدة عربي، من غير عمود كود
  const csv=['الاسم,رقم القطعة,يركب على,النوع,مجموعة البدائل,سعر البيع,سعر الميكانيكي,التكلفة,الكمية الافتتاحية,التصنيف,الوحدة',
    'تيل فرامل أمامي,45105-BX,بوكسر 150، بوكسر 100,أصلي,تيل أمامي بوكسر,90,75,60,8,فرامل وعفشة,طقم',
    'تيل فرامل أمامي صيني,CN-4510,بوكسر 150,هاي كوبي,تيل أمامي بوكسر,50,42,30,20,فرامل وعفشة,طقم',
    'سلسلة كاتينة,BJ-428H,تكتك باجاج 4 بستم,,,260,,180,2,قطع تكاتك,قطعة',
    'بوجيه مكرر,C7HSA,بوكسر,أصلي,,70,,45,5,كهرباء وإضاءة,قطعة'].join('\n');
  A.call(csv=>csvPreview('products',csv),csv);await tick();
  const preview=A.call(()=>document.getElementById('modal')?.textContent.replace(/\s+/g,' ')||'');
  assert.match(preview,/الكود أو الباركود موجود في المخزون/,'duplicate part number flagged');
  A.call(()=>{const b=[...document.querySelectorAll('#modal button')].find(b=>/استيراد/.test(b.textContent));b.click();});await tick(250);await settle();
  const got=J(A.call(()=>db.products.filter(p=>p.id!=='old').map(p=>[p.name,p.sku,p.partNo,p.fits||'',p.grade||'',p.generic||'',p.wholeSalePrice||0,p.price,p.qty]).sort()));
  assert.deepEqual(got,[
    ['تيل فرامل أمامي','45105-BX','45105-BX','بوكسر 150، بوكسر 100','orig','تيل أمامي بوكسر',75,90,8],
    ['تيل فرامل أمامي صيني','CN-4510','CN-4510','بوكسر 150','copy','تيل أمامي بوكسر',42,50,20],
    ['سلسلة كاتينة','BJ-428H','BJ-428H','تكتك باجاج 4 بستم','','',0,260,2]].sort(),'imported with part fields');
  // 3) قايمة الأصناف
  const list=A.call(()=>{go('products');return document.getElementById('content').textContent.replace(/\s+/g,' ');});
  assert.match(list,/رقم 45105-BX · أصلي · يركب على: بوكسر 150، بوكسر 100/);assert.match(list,/رقم CN-4510 · تقليد/);
  // 4) البحث
  const find=q=>A.call(q=>db.products.filter(p=>snsPosMatches(p,q)).map(p=>p.name).sort().join('|'),q);
  assert.equal(find('توك توك'),'سلسلة كاتينة');assert.equal(find('تك تك باجاج'),'سلسلة كاتينة');assert.equal(find('تيل أصلي'),'تيل فرامل أمامي');assert.equal(find('تيل تقليد'),'تيل فرامل أمامي صيني');
  // قايمة البحث السريع في الكاشير بتبيّن رقم القطعة والنوع
  const dd=await (async()=>{A.call(()=>{go('pos');const i=document.getElementById('posSearch');i.value='تيل';i.dispatchEvent(new Event('input',{bubbles:true}));});await tick(350);
    return A.call(()=>document.getElementById('posSearchSuggest')?.textContent.replace(/\s+/g,' ')||'');})();
  assert.match(dd,/45105-BX · أصلي/);assert.match(dd,/CN-4510 · تقليد/);
  // 5) الفاتورة: رقم القطعة على السطر وفي الطباعة
  const sale=J(A.call(()=>{go('pos');const id=db.products.find(p=>p.partNo==='BJ-428H').id;cart=[{lid:uid(),pid:id,qty:1}];renderCart();const pp=document.getElementById('posPay');pp.value='cash';pp.dispatchEvent(new Event('change',{bubbles:true}));
    const n=db.sales.length;posCheckout();try{closeModal();}catch(_){}
    const s=db.sales.at(-1);viewInvoice('sale',s.id);const view=document.getElementById('modal')?.textContent||'';try{closeModal();}catch(_){}
    return {saved:db.sales.length>n,partNo:s.items[0].partNo,name:snsInvoiceItemName(s.items[0]),view:/سلسلة كاتينة — BJ-428H/.test(view)};}));
  assert.deepEqual(sale,{saved:true,partNo:'BJ-428H',name:'سلسلة كاتينة — BJ-428H',view:true});
  // 6) بطاقة الصنف: من غير الوزن والصلاحية وIMEI والتشغيلات
  const vis=async(pid)=>{A.call(pid=>productForm(pid||undefined),pid);await tick(120);const r=J(A.call(()=>{const show=id=>{const el=document.getElementById(id);if(!el)return 'none';
      const body=el.closest('.modal-b');const hidden=[...(body?.classList||[])];return hidden;};return {cls:[...(document.querySelector('#modal .modal-b')?.classList||[])].filter(c=>c.startsWith('sns-hide')).sort(),
      css:[...document.styleSheets].some(ss=>{try{return [...ss.cssRules].some(r=>/sns-hide-weight/.test(r.cssText));}catch(_){return false;}})};}));try{A.call(()=>closeModal());}catch(_){}return r;};
  const v1=await vis('');assert.deepEqual(v1.cls,['sns-hide-batch','sns-hide-expiry','sns-hide-online','sns-hide-serial','sns-hide-weight']);assert.ok(v1.css,'hiding rule installed');
  A.call(()=>{findProduct('old').expiry='2027-06-01';});const v2=await vis('old');assert.deepEqual(v2.cls,['sns-hide-batch','sns-hide-online','sns-hide-serial','sns-hide-weight'],'an item that uses expiry keeps it');
  A.call(()=>snsSetActivity('supermarket'));const v3=await vis('');assert.deepEqual(v3.cls,[],'other activities untouched');
  assert.deepEqual(J(A.call(()=>[snsImportFields('products').some(f=>f.key==='partNo'),snsBizTypeName(db.settings.bizProfile)!=='قطع غيار الموتوسيكلات والتكاتك'])),[false,true]);
  assert.deepEqual(A.errors||[],[]);
  console.log('PASS r175 moto parts review: activity name, import with part columns (part no as code, grade words, mechanic price, duplicate caught), part line in item list, part no on the invoice (same name used by the receipt), tuk-tuk and grade search, tidy item card');
  process.exit(0);
})().catch(e=>{console.error(e);process.exit(1);});
