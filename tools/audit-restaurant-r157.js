// فحص r157: يوم كامل لمطعم (مش اختبار في السلسلة) على خادم حقيقي (PGlite)، الكاشير والمالك.
// وصفة بتخصم مكونات، طاولة، تيك أواي، دليفري برسوم، بقشيش، تقسيم حساب، شاشة المطبخ، إلغاء بعد المطبخ، تقفيل الشيفت، المطابقة.
const R='/home/claude/w/fatorty11-main/';process.chdir(R);
const fs=require('node:fs/promises');
const {ids,createAccountingDatabase}=require(R+'tools/accounting-postgres-fixture');const {createShopApp}=require(R+'tools/shop-app-fixture');
const plain=v=>JSON.parse(JSON.stringify(v));const r2=v=>Math.round(v*100)/100+0;const tick=(ms=40)=>new Promise(r=>setTimeout(r,ms));
const findings=[];const find=(area,what,detail)=>{findings.push({area,what,detail});console.log('FINDING',area,'—',what,detail?JSON.stringify(detail).slice(0,600):'');};
const step=(name,fn)=>fn().then(v=>{console.log('ok',name,v===undefined?'':JSON.stringify(v).slice(0,400));return v;},e=>{find(name,'خطأ أثناء الخطوة',String(e&&e.stack||e).split('\n').filter(l=>!/pglite/.test(l)).slice(0,4).join(' | '));});
(async()=>{const pg=await createAccountingDatabase();const apps=[];try{
  for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  await pg.exec(await fs.readFile('tools/fixtures/stock-reservations.sql.reference','utf8'));
  for(const f of ['sns-r75-stock-integrity.sql','sns-r76-supplier-finance.sql','sns-r117-cairo-date.sql','sns-r82-warehouse-availability.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  const day=(await pg.query('select current_date::text d')).rows[0].d;
  const A=createShopApp(pg,ids.owner,'manager');apps.push(A);A.day(day);A.online(true);
  const settle=async(app=A)=>{await app.evalJs('snsWaitForSync(CURRENT_ORG)');await app.sync();for(const x of apps)await x.evalJs('pullV2()');};
  const stub=app=>app.call(()=>{window.confirmBox=async()=>true;window.fatAskAccount=async()=>'cash';window.promptBox=async()=>'نسي الطلب';window.printThermal=()=>{};window.print=()=>{};});
  stub(A);
  await step('نشاط مطعم، ضريبة 14%، وصفات',async()=>{A.call(()=>{snsSetActivity('restaurant');Object.assign(db.settings,{vat:14,posVat:true,cashierMustShift:true});
    db.products=[
      {id:'bun',name:'عيش برجر',unit:'قطعة',qty:100,bq:{main:100},cost:3,price:0,cat:'خامات',itemType:'raw'},
      {id:'meat',name:'لحمة مفرومة',unit:'كيلو',qty:10,bq:{main:10},cost:400,price:0,cat:'خامات',itemType:'raw',allowFraction:true},
      {id:'chs',name:'شيدر',unit:'شريحة',qty:200,bq:{main:200},cost:2,price:0,cat:'خامات',itemType:'raw'},
      {id:'brg',name:'برجر كلاسيك',unit:'قطعة',qty:0,cost:0,price:120,cat:'سندوتشات',components:[{pid:'bun',qty:1},{pid:'meat',qty:0.15}],itemType:'menu'},
      {id:'cbr',name:'تشيز برجر',unit:'قطعة',qty:0,cost:0,price:140,cat:'سندوتشات',components:[{pid:'bun',qty:1},{pid:'meat',qty:0.15},{pid:'chs',qty:2}],itemType:'menu'},
      {id:'cola',name:'كولا',unit:'كانز',qty:48,bq:{main:48},cost:12,price:25,cat:'مشروبات'}];
    db.banks=[{id:'card',name:'ماكينة الفيزا',opening:0}];_rebuildProdIdx();});await settle();
    return plain(A.call(()=>({act:snsActivityType(),kds:typeof fatKdsEnabled==='function'&&fatKdsEnabled(),orderTypes:typeof fatBizHasOrderTypes==='function'&&fatBizHasOrderTypes()})));});
  const C=createShopApp(pg,ids.cashier,'cashier');apps.push(C);C.day(day);C.online(true);await C.evalJs('pullV2()');stub(C);
  await step('الكاشير يفتح شيفت بدرج 500',async()=>{C.call(()=>{go('pos');shiftOpen();document.getElementById('sh_ofloat').value='500';shiftConfirmOpen();});await settle(C);
    return plain(C.call(()=>({open:!!shiftSessionLoad(),float:shiftSessionLoad()?.openFloat})));});
  const sale=async(app,o)=>{const r=app.call(o=>{go('pos');cart=[];const out={notes:[]};
      setOrderType(o.type||'dinein');
      if(o.table){const t=document.getElementById('posTableNo');if(t){t.value=o.table;t.dispatchEvent(new Event('input',{bubbles:true}));t.dispatchEvent(new Event('change',{bubbles:true}));posTableChanged();}else out.notes.push('no table field');}
      if(o.delivery!=null){const d=document.getElementById('posDeliveryFee');if(d){d.value=String(o.delivery);d.dispatchEvent(new Event('input',{bubbles:true}));posDeliveryChanged();}else out.notes.push('no delivery fee field');}
      for(const [pid,q] of o.lines){posTap(pid);if(document.getElementById('pickQty'))pickerConfirm();const l=cart.find(x=>x.pid===pid);if(!l){out.notes.push('not added '+pid);continue;}l.qty=q;}
      renderCart();
      if(o.tip){const t=document.getElementById('posTip');if(t){t.value=String(o.tip);t.dispatchEvent(new Event('input',{bubbles:true}));t.dispatchEvent(new Event('change',{bubbles:true}));window._posTipVal=String(o.tip);}else out.notes.push('no tip field');}
      const p=document.getElementById('posPay');p.value=o.pay||'cash';p.dispatchEvent(new Event('change',{bubbles:true}));
      if(o.pay==='card'){const a=document.getElementById('posAcct');if(a){a.value='card';a.dispatchEvent(new Event('change',{bubbles:true}));}}
      out.calc=JSON.parse(JSON.stringify(posCalc()));
      const n=db.sales.length;posCheckout();try{closeModal();}catch(_){}
      if(db.sales.length>n){const s=db.sales.at(-1);Object.assign(out,{id:s.id,no:s.no,total:s.total,vat:s.vat,tip:s.tip??s.tipAmount??null,delivery:s.delivery??s.deliveryFee??null,type:s.orderType,table:s.table,kds:s.kds?.status||null,items:s.items.map(i=>[i.pid,i.qty,i.price])});}
      else out.refused=document.getElementById('toast')?.textContent||'';return out;},o);
    await tick(80);await settle(app);if(r.notes?.length)find('البيع','حاجة ماحصلتش زي المتوقع',r);if(r.refused!=null)find('البيع','البيع اترفض',r);return r;};
  const stock=()=>plain(A.call(()=>Object.fromEntries(['bun','meat','chs','cola'].map(id=>[id,r2(findProduct(id).qty)]))));
  const s0=stock();
  const s1=await step('طاولة 5: 2 برجر + تشيز برجر + 2 كولا كاش',()=>sale(C,{type:'dinein',table:'5',lines:[['brg',2],['cbr',1],['cola',2]]}));
  await step('المخزون: الوصفة بتخصم المكونات',async()=>{const s=stock();const want={bun:s0.bun-3,meat:r2(s0.meat-0.45),chs:s0.chs-2,cola:s0.cola-2};
    for(const k of Object.keys(want))if(r2(s[k])!==r2(want[k]))find('الوصفة','الخامة ماتخصمتش صح: '+k,{want:want[k],got:s[k]});return s;});
  await step('شاشة المطبخ: الطلب ظاهر وبيتحرك لحد «اتقدم»',async()=>{const r=plain(A.call(id=>{const l=fatKdsList();const s=l.find(x=>x.id===id);if(!s)return {inList:false,count:l.length};fatKdsSet(id,'preparing');fatKdsSet(id,'ready');const ready=db.sales.find(x=>x.id===id).kds.status;fatKdsSet(id,'served');return {inList:true,ready,after:fatKdsList().some(x=>x.id===id)};},s1?.id));
    if(!r.inList)find('المطبخ','الطلب مش ظاهر في شاشة المطبخ',r);await settle();return r;});
  const s2=await step('تيك أواي: تشيز برجر + كولا فيزا',()=>sale(C,{type:'takeaway',lines:[['cbr',1],['cola',1]],pay:'card'}));
  const s3=await step('دليفري: 3 برجر + رسوم توصيل 20 كاش',()=>sale(C,{type:'delivery',delivery:20,lines:[['brg',3]]}));
  if(s3?.calc){const want=r2(3*120*1.14+20);if(r2(s3.total)!==want&&r2(s3.total)!==r2(3*120*1.14+20*1.14))find('الدليفري','رسوم التوصيل مش في الإجمالي',{want,got:s3.total,calc:s3.calc});}
  const s4=await step('بقشيش 15 على طاولة 2',()=>sale(C,{type:'dinein',table:'2',lines:[['brg',1]],tip:15}));
  await step('تقسيم الحساب بالتساوي على 3',async()=>{const r=plain(C.call(()=>{go('pos');cart=[];posTap('brg');if(document.getElementById('pickQty'))pickerConfirm();posTap('cola');renderCart();cart.forEach(l=>l.qty=2);renderCart();
      posSplitBill();const n=document.getElementById('splitN');if(n)n.value='3';let shares=null;try{splitEqStart();shares=[...document.querySelectorAll('#modal')].map(m=>m.textContent.replace(/\s+/g,' ').slice(0,300));}catch(e){shares='threw '+e.message;}
      const total=posCalc().total;try{closeModal();}catch(_){}cart=[];renderCart();return {total,shares};}));
    if(/undefined|NaN/.test(JSON.stringify(r)))find('تقسيم الحساب','فيه undefined أو NaN',r);return r;});
  // إلغاء بعد المطبخ (المالك): الطلب اتعمل وراح المطبخ، العميل مشي
  const s5=await step('طلب تيك أواي 2 برجر كاش ثم إلغاء من المالك بعد المطبخ',async()=>{const s=await sale(C,{type:'takeaway',lines:[['brg',2]]});if(!s.id)return s;
    const before=stock();const cashBefore=A.call(()=>r2(cashBalance()));
    await A.evalJs(`snsVoidSaleReview('${s.id}')`);await tick(120);try{A.call(()=>closeModal());}catch(_){}await settle();
    const after=stock();const v=plain(A.call(id=>{const x=db.sales.find(y=>y.id===id);return {voided:!!(x?.voided||x?.canceled),exists:!!x,kds:x?.kds?.status};},s.id));
    if(!v.voided&&v.exists)find('الإلغاء','الفاتورة ماتلغتش',v);
    if(r2(after.bun-before.bun)!==2||r2(after.meat-before.meat)!==0.3)find('الإلغاء','الخامات مارجعتش بعد الإلغاء',{before,after});
    const cashAfter=A.call(()=>r2(cashBalance()));if(r2(cashBefore-cashAfter)!==r2(s.total))find('الإلغاء','فلوس الفاتورة مارجعتش من الدرج',{cashBefore,cashAfter,total:s.total});
    const inKds=A.call(id=>fatKdsList().some(x=>x.id===id),s.id);if(inKds)find('الإلغاء','الطلب الملغي لسه ظاهر في المطبخ',{});
    return {...v,before,after,cashBefore,cashAfter};});
  // تقفيل الشيفت
  const shift=await step('الكاشير يقفل الشيفت',async()=>{const r=plain(C.call(()=>{const sh=shiftSessionLoad();let calc=null;try{calc=JSON.parse(JSON.stringify(computeShift?computeShift(today()):null));}catch(e){calc='err '+e.message;}
      window.shiftClose();const box=document.getElementById('modal')?.textContent.replace(/\s+/g,' ').slice(0,1500)||'';return {float:sh?.openFloat,calc,box};}));
    if(/undefined|NaN/.test(r.box))find('تقفيل الشيفت','فيه undefined أو NaN في نافذة التقفيل',r.box.slice(0,300));return r;});
  await A.sync();await C.sync();await A.evalJs('pullV2()');await C.evalJs('pullV2()');
  const v=plain(A.call(()=>({stock:Object.fromEntries(db.products.map(p=>[p.id,r2(p.qty)])),cash:r2(cashBalance()),card:r2(bankBalance('card')),
    sales:db.sales.map(s=>({no:s.no,total:s.total,vat:s.vat,pay:s.payMethod,type:s.orderType,voided:!!s.voided})),trial:fatTrialBalance('','').balanced,
    neg:db.products.filter(p=>p.qty<-1e-9).map(p=>p.id),tips:typeof snsStaffTipsBalance==='function'?snsStaffTipsBalance():null})));
  console.log('STATE',JSON.stringify(v));console.log('TIPSALE',JSON.stringify(plain(A.call(()=>{const s=db.sales.find(x=>x.tip>0);return s&&{total:s.total,vat:s.vat,tip:s.tip,sub:s.sub,posting:s.posting,profit:s.profit,tipsBal:snsStaffTipsBalance(s.branch)};}))));
  // المطابقة اليدوية
  const live=v.sales.filter(s=>!s.voided);const cashSales=r2(live.filter(s=>s.pay==='cash').reduce((t,s)=>t+s.total,0));const cardSales=r2(live.filter(s=>s.pay==='card').reduce((t,s)=>t+s.total,0));
  console.log('cash sales',cashSales,'card sales',cardSales,'cash book',v.cash,'card book',v.card);
  if(r2(v.card)!==cardSales)find('الفيزا','رصيد الماكينة مش زي مبيعات الفيزا',{card:v.card,cardSales});
  if(!(r2(v.cash)===cashSales||r2(v.cash)===r2(cashSales+15)))find('الدرج','الدرج مش زي مبيعات الكاش (بالبقشيش أو من غيره)',{cash:v.cash,cashSales});
  if(!v.trial)find('الميزان','ميزان المراجعة مش متوازن',{});
  if(v.neg.length)find('المخزون','سالب',v.neg);
  if(!['brg','cbr'].every(id=>v.stock[id]===0))find('الوصفة','صنف المنيو اتخصم من رصيده هو',{brg:v.stock.brg,cbr:v.stock.cbr});
  for(const app of apps)if(app.errors?.length)find('أخطاء','أخطاء في الصفحة',app.errors.slice(0,5));
}catch(e){find('السكريبت','توقف',String(e.stack||e).split('\n').filter(l=>!/pglite/.test(l)).slice(0,6).join(' | '));}finally{console.log('\nFINDINGS',findings.length);for(const f of findings)console.log('-',f.area,'|',f.what,'|',JSON.stringify(f.detail||'').slice(0,700));process.exit(0);}})();
