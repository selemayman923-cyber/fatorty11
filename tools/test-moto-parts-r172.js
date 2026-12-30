// r172: نشاط «قطع غيار الموتوسيكلات والتكاتك»: أقسام جاهزة، «رقم القطعة» و«يركب على» من بطاقة الصنف ويتدور عليهم في الكاشير،
// «أصلي / تقليد»، بدائل من نفس المجموعة لما القطعة تخلص، وسعر الجملة باسم «سعر الميكانيكي». الحقول بتتزامن للجهاز التاني.
const assert=require('node:assert/strict');const fs=require('node:fs/promises');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const plain=v=>v===undefined?v:JSON.parse(JSON.stringify(v));const tick=(ms=40)=>new Promise(r=>setTimeout(r,ms));
(async()=>{const pg=await createAccountingDatabase();
  for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  const day=(await pg.query('select current_date::text d')).rows[0].d;
  const A=createShopApp(pg,ids.owner,'manager');A.day(day);A.online(true);
  // 1) اختيار النشاط من الدليل
  const pick=plain(A.call(()=>{const f=SNS_INDUSTRY_CATALOG.fields.moto_parts;const sector=SNS_INDUSTRY_CATALOG.sectors.find(s=>s.fields.includes('moto_parts'));
    snsSetActivity('autoparts',{industryKey:'moto_parts'});window.confirmBox=async()=>true;window.printThermal=()=>{};Object.assign(db.settings,{vat:0,cashierMustShift:false});
    return {activity:f?.activity,sector:sector?.key,key:db.settings.bizProfile?.industryKey,cats:snsActivityCategories('autoparts')};}));
  assert.equal(pick.activity,'autoparts');assert.equal(pick.sector,'automotive');assert.equal(pick.key,'moto_parts');
  assert.ok(pick.cats.includes('قطع تكاتك')&&pick.cats.includes('فرامل وعفشة'),'motorcycle categories: '+pick.cats);
  A.call(()=>{db.products=[{id:'p1',name:'تيل فرامل أمامي',cat:'فرامل وعفشة',unit:'قطعة',qty:0,bq:{main:0},cost:60,price:90},
    {id:'p2',name:'تيل فرامل أمامي صيني',cat:'فرامل وعفشة',unit:'قطعة',qty:6,bq:{main:6},cost:30,price:50,wholeSalePrice:42},
    {id:'p3',name:'بوجيه',cat:'كهرباء وإضاءة',unit:'قطعة',qty:10,bq:{main:10},cost:20,price:35}];_rebuildProdIdx();});
  await A.evalJs('snsWaitForSync(CURRENT_ORG)');await A.sync();
  // 2) بطاقة الصنف فيها الحقول الجديدة، والحفظ بيسجلها
  for(const [id,v] of [['p1',{partNo:'45105-BX',fits:'بوكسر 150، تكتك باجاج',grade:'orig',generic:'تيل أمامي بوكسر'}],['p2',{partNo:'CN-4510',fits:'بوكسر 150',grade:'copy',generic:'تيل أمامي بوكسر'}]]){
    A.call(id=>productForm(id),id);await tick(20);
    const form=plain(A.call(()=>({ids:['f_partNo','f_fits','f_grade','f_generic'].filter(k=>document.getElementById(k)),ws:document.getElementById('f_wholesale')?.closest('.field')?.querySelector('label')?.textContent||''})));
    assert.deepEqual(form.ids,['f_partNo','f_fits','f_grade','f_generic'],'part fields in the form');assert.match(form.ws,/الميكانيكي/);
    A.call(v=>{for(const [k,x] of Object.entries(v))document.getElementById(k==='generic'?'f_generic':'f_'+k).value=x;},v);
    await A.evalJs(`saveProduct('${id}')`);try{A.call(()=>closeModal());}catch(_){}}
  assert.deepEqual(plain(A.call(()=>{const p=findProduct('p1');return [p.partNo,p.fits,p.grade,p.generic,p.price,p.qty];})),['45105-BX','بوكسر 150، تكتك باجاج','orig','تيل أمامي بوكسر',90,0]);
  // صنف جديد من البطاقة
  A.call(()=>{productForm();});await tick(20);
  A.call(()=>{document.getElementById('f_name').value='جوان كرتير';document.getElementById('f_price').value='25';const c=document.getElementById('f_cost');if(c)c.value='12';
    const cat=document.getElementById('f_cat');if(cat)cat.value='قطع تكاتك';const q=document.getElementById('f_qty');if(q)q.value='4';document.getElementById('f_partNo').value='GK-77';document.getElementById('f_fits').value='تكتك';document.getElementById('f_grade').value='hack';});
  await A.evalJs('saveProduct()');const t=A.call(()=>document.getElementById('toast')?.textContent||'');try{A.call(()=>closeModal());}catch(_){}
  const added=plain(A.call(()=>{const p=db.products.find(x=>x.name==='جوان كرتير');return p?[p.partNo,p.fits,p.grade||'']:null;}));
  assert.deepEqual(added,['GK-77','تكتك',''],'new item keeps part fields; an unknown grade is dropped · '+t);
  // 3) الكاشير: بحث برقم القطعة وبـ«يركب على»، والكارت بيبين النوع
  const find=q=>A.call(q=>db.products.filter(p=>snsPosMatches(p,q)).map(p=>p.id).sort().join(','),q);
  assert.equal(find('45105-BX'),'p1');assert.equal(find('cn-4510'),'p2');assert.equal(find('باجاج'),'p1');assert.equal(find('تيل بوكسر'),'p1,p2');
  assert.deepEqual(plain(A.call(()=>snsPosExactCode(db.products,'GK-77').map(p=>p.name))),['جوان كرتير']);
  const card=A.call(()=>{go('pos');renderPosGrid('بوكسر');return document.getElementById('posGrid').textContent;});
  assert.match(card,/أصلي/);assert.match(card,/تقليد/);assert.match(card,/يركب على: بوكسر 150/);
  // 4) الأصلي خلص: يطلع التقليد بديل
  const alt=plain(A.call(()=>{cart=[];posTap('p1');const m=document.getElementById('modal');const o={hint:m?.querySelector('.hint')?.textContent||'',items:[...(m?.querySelectorAll('[data-pid]')||[])].map(b=>[b.dataset.pid,b.textContent])};
    m?.querySelector('[data-pid="p2"]')?.click();return {...o,cart:cart.map(l=>[l.pid,l.qty])};}));
  assert.match(alt.hint,/القطعة دي خلصت/);assert.equal(alt.items.length,1);assert.equal(alt.items[0][0],'p2');assert.match(alt.items[0][1],/تقليد/);assert.deepEqual(alt.cart,[['p2',1]]);
  try{A.call(()=>closeModal());}catch(_){}
  // 5) سعر الميكانيكي = سعر الجملة، واسم المجموعة
  const ws=plain(A.call(()=>{const p=findProduct('p2');const was=posPriceTier;posPriceTier='wholesale';const price=effPrice(p);posPriceTier=was;
    return {price,tier:snsTierName('wholesale'),group:snsCustomerGroup({tier:'wholesale'}),retail:snsTierName('default')};}));
  assert.deepEqual(ws,{price:42,tier:'ميكانيكي / جملة',group:'ميكانيكي / ورشة',retail:'قطاعي'});
  // اسم المالك نفسه بيفضل
  assert.equal(A.call(()=>{db.settings.priceTierNames={wholesale:'ورش'};const t=snsTierName('wholesale')+'|'+snsCustomerGroup({tier:'wholesale'});delete db.settings.priceTierNames;return t;}),'ورش|ورش');
  // 6) الجهاز التاني بيشوف الحقول
  await A.evalJs('snsWaitForSync(CURRENT_ORG)');await A.sync();
  const C=createShopApp(pg,ids.cashier,'cashier');C.day(day);C.online(true);await C.evalJs('pullV2()');
  assert.deepEqual(plain(C.call(()=>{const p=findProduct('p1');return [p?.partNo,p?.fits,p?.grade,db.products.filter(x=>snsPosMatches(x,'باجاج')).map(x=>x.id)];})),['45105-BX','بوكسر 150، تكتك باجاج','orig',['p1']]);
  // 7) نشاط تاني: مفيش الحقول ولا الأسماء
  A.call(()=>{snsSetActivity('supermarket');productForm('p3');});await tick(20);
  assert.deepEqual(plain(A.call(()=>[!!document.getElementById('f_fits'),snsTierName('wholesale'),snsPartLine(findProduct('p1'))])),[false,'جملة (كميات)','']);
  A.call(()=>{try{closeModal();}catch(_){}snsSetActivity('autoparts',{industryKey:'car_parts'});});
  assert.deepEqual(plain(A.call(()=>snsActivityCategories('autoparts'))),['قطع غيار','زيوت','إكسسوارات سيارات'],'car parts keep their categories');
  assert.deepEqual(A.errors||[],[]);assert.deepEqual(C.errors||[],[]);
  console.log('PASS r172 motorcycle parts: ready categories, part number + fits + grade on the item card, searchable at the till, alternatives when a part runs out, mechanic price, synced');
  process.exit(0);
})().catch(e=>{console.error(e);process.exit(1);});
