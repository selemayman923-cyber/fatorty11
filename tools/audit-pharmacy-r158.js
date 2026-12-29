// فحص r158: يوم صيدلية (مش اختبار في السلسلة) على خادم حقيقي (PGlite)، الكاشير والمالك.
// تشغيلات وصلاحية (الأقرب انتهاء يتباع الأول)، تشغيلة منتهية، علبة وشريط، مرتجع عميل، مرتجع للمورد، المطابقة.
const R='/home/claude/w/fatorty11-main/';process.chdir(R);
const fs=require('node:fs/promises');
const {ids,createAccountingDatabase}=require(R+'tools/accounting-postgres-fixture');const {createShopApp}=require(R+'tools/shop-app-fixture');
const plain=v=>JSON.parse(JSON.stringify(v));const r2=v=>Math.round(v*100)/100+0;const tick=(ms=40)=>new Promise(r=>setTimeout(r,ms));
const findings=[];const find=(area,what,detail)=>{findings.push({area,what,detail});console.log('FINDING',area,'—',what,detail?JSON.stringify(detail).slice(0,600):'');};
const step=(name,fn)=>fn().then(v=>{console.log('ok',name,v===undefined?'':JSON.stringify(v).slice(0,500));return v;},e=>{find(name,'خطأ أثناء الخطوة',String(e&&e.stack||e).split('\n').filter(l=>!/pglite/.test(l)).slice(0,4).join(' | '));});
(async()=>{const pg=await createAccountingDatabase();const apps=[];try{
  for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  await pg.exec(await fs.readFile('tools/fixtures/stock-reservations.sql.reference','utf8'));
  for(const f of ['sns-r75-stock-integrity.sql','sns-r76-supplier-finance.sql','sns-r117-cairo-date.sql','sns-r82-warehouse-availability.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  const day=(await pg.query('select current_date::text d')).rows[0].d;
  const A=createShopApp(pg,ids.owner,'manager');apps.push(A);A.day(day);A.online(true);
  const settle=async(app=A)=>{await app.evalJs('snsWaitForSync(CURRENT_ORG)');await app.sync();for(const x of apps)await x.evalJs('pullV2()');};
  const stub=app=>app.call(()=>{window.confirmBox=async()=>true;window.fatAskAccount=async()=>'cash';window.promptBox=async()=>'';window.printThermal=()=>{};window.print=()=>{};});
  stub(A);
  await step('نشاط صيدلية، تشغيلات',async()=>{A.call(()=>{snsSetActivity('pharmacy');Object.assign(db.settings,{vat:0,cashierMustShift:false});
    db.products=[
      {id:'pan',name:'بنادول إكسترا',unit:'شريط',unitFactor:3,buyUnit:'علبة',qty:36,bq:{main:36},cost:10,price:15,cat:'مسكنات',barcode:'6221000000101',trackBatch:true,
        batches:[{id:'bA',code:'A-11',expiry:'2027-01-31',qty:6,branch:'main',cost:10,received:'2026-10-01'},{id:'bB',code:'B-22',expiry:'2027-09-30',qty:30,branch:'main',cost:10,received:'2026-11-01'}]},
      {id:'amx',name:'أموكسيسيلين 500',unit:'علبة',qty:8,bq:{main:8},cost:40,price:55,cat:'مضادات',trackBatch:true,
        batches:[{id:'bX',code:'X-01',expiry:'2026-12-01',qty:3,branch:'main',cost:40,received:'2026-06-01'},{id:'bY',code:'Y-02',expiry:'2027-06-30',qty:5,branch:'main',cost:40,received:'2026-11-20'}]},
      {id:'vit',name:'فيتامين سي',unit:'علبة',qty:20,bq:{main:20},cost:30,price:45,cat:'فيتامينات'}];
    db.suppliers=[{id:'s1',name:'شركة الأدوية',phone:'01200000002',balance:0}];db.customers=[{id:'c1',name:'أم محمد',phone:'01000000009',balance:0}];_rebuildProdIdx();_rebuildCustIdx();});await settle();
    return plain(A.call(()=>({act:snsActivityType(),batch:fatBatchOn(findProduct('pan'))})));});
  const C=createShopApp(pg,ids.cashier,'cashier');apps.push(C);C.day(day);C.online(true);await C.evalJs('pullV2()');stub(C);C.call(()=>{db.settings.cashierMustShift=false;});
  const lots=pid=>plain(A.call(pid=>(findProduct(pid).batches||[]).map(b=>[b.code||'-',b.expiry,b.qty]),pid));
  const sale=async(app,lines,o={})=>{const r=app.call(([lines,o])=>{go('pos');cart=[];const out={notes:[]};
      for(const [pid,q] of lines){posTap(pid);if(document.getElementById('pickQty'))pickerConfirm();const l=cart.find(x=>x.pid===pid);if(!l){out.notes.push('not added '+pid+': '+(document.getElementById('toast')?.textContent||''));continue;}l.qty=q;}
      renderCart();if(o.cust){const s=document.getElementById('posCustomer');s.value=o.cust;s.dispatchEvent(new Event('change',{bubbles:true}));}
      const p=document.getElementById('posPay');p.value=o.pay||'cash';p.dispatchEvent(new Event('change',{bubbles:true}));
      if(!cart.length)return {...out,refused:document.getElementById('toast')?.textContent||'empty cart'};
      const n=db.sales.length;posCheckout();try{closeModal();}catch(_){}
      if(db.sales.length>n){const s=db.sales.at(-1);Object.assign(out,{id:s.id,no:s.no,total:s.total,items:s.items.map(i=>[i.pid,i.qty,i.price,i.batches||i.lots||null])});}else out.refused=document.getElementById('toast')?.textContent||'';return out;},[lines,o]);
    await tick(80);await settle(app);return r;};
  // 1) البيع بالأقرب انتهاء
  const s1=await step('الكاشير يبيع 8 شرايط بنادول: 6 من A (أقرب انتهاء) و2 من B',async()=>{const r=await sale(C,[['pan',8]]);const l=lots('pan');
    const a=l.find(x=>x[0]==='A-11'),b=l.find(x=>x[0]==='B-22');if((a?.[2]||0)!==0||b?.[2]!==28)find('التشغيلات','البيع ماخدش من الأقرب انتهاء الأول',{lots:l});return {r,lots:l};});
  // 2) تشغيلة منتهية: أموكسيسيلين فيه 3 علب منتهية و5 سليمة — البيع لازم مايطلعش من المنتهي
  await step('بيع 2 أموكسيسيلين: لازم يطلعوا من التشغيلة السليمة مش المنتهية',async()=>{const r=await sale(C,[['amx',2]]);const l=lots('amx');
    const x=l.find(z=>z[0]==='X-01');if(r.id&&(x?.[2]??0)<3)find('التشغيلات','اتباع من تشغيلة منتهية الصلاحية',{lots:l,sale:r});
    if(!r.id)find('التشغيلات','البيع اترفض مع إن فيه تشغيلة سليمة',r);return {r,lots:l};});
  // 3) علبة كاملة = 3 شرايط
  await step('بيع علبة بنادول كاملة (3 شرايط)',async()=>{const r=plain(C.call(()=>{go('pos');cart=[];posTap('pan');const pk=document.getElementById('pickQty');const opts=[...document.querySelectorAll('#modal button,#modal option')].map(b=>b.textContent.trim()).filter(t=>/علبة/.test(t));try{closeModal();}catch(_){}cart=[];renderCart();return {boxOption:opts};}));
    if(!r.boxOption.length)find('علبة وشريط','مفيش اختيار «علبة» في البيع؛ الكاشير لازم يكتب 3 شرايط بإيده',r);return r;});
  // 4) شراء علب من المورد بتشغيلة جديدة
  await step('المالك يشتري 4 علب بنادول (12 شريط) آجل',async()=>{A.call(()=>{invoiceForm('purchase',null,'s1');invLines=[{pid:'pan',qty:12,price:10}];renderInvLines();calcInv();const pm=document.getElementById('inv_pm');pm.value='credit';pm.dispatchEvent(new Event('change',{bubbles:true}));});
    await A.evalJs('saveInvoice()');try{A.call(()=>closeModal());}catch(_){}await settle();return {qty:A.call(()=>findProduct('pan').qty),lots:lots('pan'),supplier:A.call(()=>findSupplier('s1').balance)};});
  // 5) مرتجع عميل لشريط
  if(s1?.r?.id)await step('مرتجع شريط من فاتورة البنادول (المالك)',async()=>{A.call(id=>{returnForm('sale',id);retLines.forEach(l=>l.ret=0);retLines[0].ret=1;calcRet();const rr=document.getElementById('retReason');if(rr&&rr.options?.length>1)rr.value=rr.options[1].value;},s1.r.id);
    const n=A.call(()=>db.returns.length);await A.evalJs('saveReturn()');try{A.call(()=>closeModal());}catch(_){}await settle();
    const ok=A.call(n=>db.returns.length>n,n);if(!ok)find('المرتجع','المرتجع اترفض',{toast:A.call(()=>document.getElementById('toast').textContent)});return {ok,lots:lots('pan')};});
  // 6) مرتجع للمورد قبل الانتهاء: التشغيلة المنتهية X-01 ترجع للمورد
  await step('مرتجع للمورد: 3 علب أموكسيسيلين X-01 المنتهية',async()=>{const r=plain(A.call(()=>{let how=null;
      if(typeof snsWriteOffBatch==='function')how='writeOff available';
      const b=findProduct('amx').batches.find(x=>x.code==='X-01');try{snsFreeReturnForm('purchase',{supplierId:'s1'});}catch(e){return {err:e.message,how};}
      const m=document.getElementById('modal')?.textContent.replace(/\s+/g,' ').slice(0,300)||'';try{closeModal();}catch(_){}return {how,modal:m,lot:b&&b.qty};}));
    if(/undefined|NaN/.test(JSON.stringify(r)))find('مرتجع المورد','فيه undefined أو NaN',r);return r;});
  // 7) روشتة وبدائل
  await step('روشتة وبدائل',async()=>{const r=plain(A.call(()=>({prescriptionField:!!document.querySelector('#posRx,#posPrescription'),generic:typeof snsAlternatives==='function'})));
    if(!r.generic)find('البدائل','مفيش بدائل بالمادة الفعالة: لو الصنف خلص الكاشير مايعرفش يقترح بديل',r);return r;});
  await A.sync();await C.sync();await A.evalJs('pullV2()');await C.evalJs('pullV2()');
  const v=plain(A.call(()=>({stock:Object.fromEntries(db.products.map(p=>[p.id,[r2(p.qty),(p.batches||[]).reduce((t,b)=>t+(+b.qty||0),0)]])),cash:r2(cashBalance()),trial:fatTrialBalance('','').balanced,
    neg:db.products.filter(p=>p.qty<-1e-9||(p.batches||[]).some(b=>b.qty<-1e-9)).map(p=>p.id),supplier:findSupplier('s1').balance})));
  console.log('STATE',JSON.stringify(v));
  for(const [id,[q,b]] of Object.entries(v.stock))if(findProductBatched(id)&&Math.abs(q-b)>1e-6)find('التشغيلات','مجموع التشغيلات مش زي الكمية: '+id,{qty:q,batches:b});
  function findProductBatched(id){return ['pan','amx'].includes(id);}
  if(!v.trial)find('الميزان','مش متوازن',{});if(v.neg.length)find('المخزون','سالب',v.neg);
  for(const app of apps)if(app.errors?.length)find('أخطاء','أخطاء في الصفحة',app.errors.slice(0,5));
}catch(e){find('السكريبت','توقف',String(e.stack||e).split('\n').filter(l=>!/pglite/.test(l)).slice(0,6).join(' | '));}finally{console.log('\nFINDINGS',findings.length);for(const f of findings)console.log('-',f.area,'|',f.what,'|',JSON.stringify(f.detail||'').slice(0,700));process.exit(0);}})();
