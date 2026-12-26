// فحص r143: عميل أقمشة جديد من الصفر على نسخة PGlite (مش اختبار في السلسلة).
// محل فاضي ← نشاط أقمشة ← مخزن تاني ← أصناف من الشاشة وملف ← أرصدة أول المدة ← فلوس أول المدة ← كاشير ← أول يوم ← مطابقة بالقرش.
const fs=require('node:fs/promises');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const plain=v=>JSON.parse(JSON.stringify(v));const r2=v=>Math.round(v*100)/100+0;const tick=(ms=30)=>new Promise(r=>setTimeout(r,ms));
const findings=[];const find=(area,what,detail)=>{findings.push({area,what,detail});console.log('FINDING',area,'—',what,detail?JSON.stringify(detail):'');};
const step=(name,fn)=>fn().then(v=>{console.log('ok',name,v===undefined?'':JSON.stringify(v));return v;},e=>{find(name,'خطأ أثناء الخطوة',String(e&&e.stack||e).split('\n').slice(0,3).join(' | '));});
(async()=>{const pg=await createAccountingDatabase();const apps=[];try{
  for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  await pg.exec(await fs.readFile('tools/fixtures/stock-reservations.sql.reference','utf8'));
  for(const f of ['sns-r75-stock-integrity.sql','sns-r76-supplier-finance.sql','sns-r117-cairo-date.sql','sns-r82-warehouse-availability.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  const day=(await pg.query('select current_date::text d')).rows[0].d;
  const recs=async()=>+(await pg.query('select count(*) n from public.v2_records where org_id=$1',[ids.mainShop])).rows[0].n;
  console.log('records on server at start:',await recs());
  const A=createShopApp(pg,ids.owner,'manager');apps.push(A);A.day(day);A.online(true);
  const settle=async(app=A)=>{await app.evalJs('snsWaitForSync(CURRENT_ORG)');await app.sync();for(const x of apps){await x.evalJs('pullV2()');}};
  const toastText=app=>app.call(()=>document.getElementById('toast')?.textContent||'');
  const input=(app,id,v)=>app.call(([id,v])=>{const e=document.getElementById(id);if(!e)throw Error('no #'+id);e.value=String(v);e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));},[id,v]);
  A.call(()=>{window.confirmBox=async()=>true;window.fatAskAccount=async()=>'cash';window.promptBox=async()=>'';window.printThermal=()=>{};});

  // 1) النشاط
  await step('اختيار نشاط أقمشة وإسفنج',async()=>{const ok=A.call(()=>snsSetActivity('upholstery'));await settle();
    const r=plain(A.call(()=>({type:snsActivityType(),up:upholsteryActive(),cats:getAllCats()})));if(!r.up)find('النشاط','نشاط الأقمشة ماتفعّلش',r);return r;});
  // 2) مخزن تاني
  await step('إضافة مخزن البيت',async()=>{A.call(()=>{go('settings');branchForm();});input(A,'b_name','مخزن البيت');A.call(()=>saveBranch(''));await settle();
    const r=plain(A.call(()=>db.branches.map(b=>b.name)));if(r.length!==2)find('المخازن','المخزن التاني ماتضافش',{branches:r,toast:toastText(A)});return r;});
  const home=A.call(()=>db.branches.find(b=>b.name==='مخزن البيت')?.id);const main=A.call(()=>db.branches.find(b=>b.name!=='مخزن البيت')?.id);
  // 3) أصناف من الشاشة
  const create=async(kind,name,cat,fields,split)=>{A.call(([kind])=>{go('products');productForm();const k=document.getElementById('up_kind');if(k){k.value=kind;k.dispatchEvent(new Event('change',{bubbles:true}));}},[kind]);
    input(A,'f_name',name);if(cat)input(A,'f_cat',cat);for(const [id,v] of Object.entries(fields))input(A,id,v);
    if(split){A.call(()=>{const t=document.getElementById('snsSplitOpeningStock');if(!t)throw Error('no split toggle');t.checked=true;t.dispatchEvent(new Event('change',{bubbles:true}));});
      A.call(split=>{for(const [w,q] of Object.entries(split)){const e=document.querySelector(`[data-opening-warehouse="${w}"]`);e.value=String(q);e.dispatchEvent(new Event('input',{bubbles:true}));}},split);}
    const n=A.call(()=>db.products.length);await A.evalJs('saveProduct()');await settle();
    const p=A.call(name=>db.products.find(x=>x.name===name)||null,name);if(!p){find('الأصناف','الصنف ماتحفظش: '+name,{toast:toastText(A)});return null;}
    return plain({id:p.id,name:p.name,unit:p.unit,qty:p.qty,bq:p.bq,cost:p.cost,price:p.price});};
  const qt=await step('قطيفة بيج بالمتر، 70.5 في الرئيسي و30 في البيت',()=>create('fabric','قطيفة بيج','أقمشة',{up_roll:'R-1',up_color:'بيج',f_price:140,f_cost:80,f_wholesale:120},{[main]:70.5,[home]:30}));
  const fm=await step('فوم أصفر 4 سم باللوح، 40 في الرئيسي',()=>create('foamPiece','فوم أصفر 4 سم','إسفنج',{f_price:300,f_cost:240,f_qty:40},null));
  // 4) أصناف من ملف أول المدة
  await step('استيراد 3 أصناف من ملف',async()=>{
    const csv=['name,sku,barcode,price,cost,qty,unit,notes','غرا صفرا,GL-1,,70,45,60,كيلو,','قماش كتان رمادي,LN-1,,110,65,45.25,متر,رف ب','فوم كحلي 5 سم,FN-5,,420,330,12,لوح,'].join('\n');
    A.call(csv=>csvPreview('products',csv),csv);await tick();
    const btn=A.call(()=>{const b=[...document.querySelectorAll('#modal button')].find(b=>/استيراد/.test(b.textContent));if(!b)return null;b.click();return b.textContent;});
    await tick(200);await settle();
    const r=plain(A.call(()=>db.products.filter(p=>['GL-1','LN-1','FN-5'].includes(p.sku)).map(p=>({sku:p.sku,qty:p.qty,bq:p.bq,unit:p.unit}))));
    if(r.length!==3)find('ملف الأصناف','ماتستوردش كل الأصناف',{button:btn,got:r,toast:toastText(A)});
    const opening=plain(A.call(()=>db.stockMoves.filter(m=>m.kind==='opening').length));return {button:btn,items:r,openingMoves:opening};});
  // 5) أرصدة أول المدة للعملاء والموردين
  const party=async(kind,name,phone,bal)=>{A.call(kind=>{go(kind==='customer'?'customers':'suppliers');partyForm(kind);},kind);input(A,'p_name',name);input(A,'p_phone',phone);input(A,'p_bal',bal);
    const n=A.call(kind=>(kind==='customer'?db.customers:db.suppliers).length,kind);await A.evalJs(`saveParty('${kind}','')`);await tick(100);await settle();
    const p=A.call(([kind,n])=>{const l=kind==='customer'?db.customers:db.suppliers;return l.length>n?l.at(-1):null;},[kind,n]);
    if(!p){find('أرصدة أول المدة','ماتحفظش '+name,{toast:toastText(A)});return null;}
    return plain({id:p.id,balance:p.balance,opening:p.openingBalance,pb:p.partyBalance||null});};
  const w1=await step('عميل ورشة الأمل عليه 1500',()=>party('customer','ورشة الأمل','01100000001',1500));
  const w2=await step('عميل ورشة النور ليه 200 (مقدم)',()=>party('customer','ورشة النور','01100000002',-200));
  const s1=await step('مورد مصنع المحلة له 3000',()=>party('supplier','مصنع المحلة','01200000001',3000));
  // 6) فلوس أول المدة
  await step('إيداع 5000 من المالك في الخزنة',async()=>{A.call(()=>{go('treasury');cashForm('in');});input(A,'c_offset','3100');input(A,'c_amt',5000);input(A,'c_note','رصيد أول المدة');A.call(()=>saveCash('in'));await settle();
    return plain(A.call(()=>db.cash.map(c=>({amount:c.amount,purpose:c.cashPurpose}))));});
  // 7) الكاشير
  const C=createShopApp(pg,ids.cashier,'cashier');apps.push(C);C.day(day);C.online(true);await C.evalJs('pullV2()');
  C.call(()=>{window.confirmBox=async()=>true;window.fatAskAccount=async()=>'cash';window.printThermal=()=>{};});
  await step('الكاشير شايف الأصناف والعملاء',async()=>{const r=plain(C.call(()=>({products:db.products.length,customers:db.customers.length,act:snsActivityType(),branches:db.branches.length})));
    if(r.products!==5||r.customers!==2||r.act!=='upholstery')find('الكاشير','الكاشير مش شايف بيانات المحل الجديد كاملة',r);return r;});
  // 8) أول يوم
  const sell=async(app,cust,lines,pay)=>{const res=app.call(([cust,lines,pay])=>{go('pos');cart=[];
      for(const [pid,q] of lines){const before=cart.length;posTap(pid);const i=document.getElementById('up_pick_amount');if(i){i.value=String(q);i.dispatchEvent(new Event('input',{bubbles:true}));document.getElementById('up_pick_add').click();}else if(cart.length>before)cart.at(-1).qty=q;else{window.__tapIssue={pid,unit:findProduct(pid)?.unit,byWeight:findProduct(pid)?.byWeight,view:current,mustShift:db.settings.cashierMustShift,shift:typeof snsCurrentShift==='function'?!!snsCurrentShift():null,modal:(document.getElementById('modal')?.innerText||'').slice(0,300),toast:document.getElementById('toast')?.textContent||''};try{closeModal();}catch(_){}cart.push({lid:uid(),pid,qty:q,price:findProduct(pid).price});}}
      renderCart();const s=document.getElementById('posCustomer');s.value=cust;s.dispatchEvent(new Event('change',{bubbles:true}));
      const p=document.getElementById('posPay');p.value=pay;p.dispatchEvent(new Event('change',{bubbles:true}));
      const n=db.sales.length;posCheckout();try{closeModal();}catch(_){}
      return db.sales.length>n?{no:db.sales.at(-1).no,total:db.sales.at(-1).total,paid:db.sales.at(-1).paidAmount,due:db.sales.at(-1).dueAmount}:{refused:document.getElementById('toast')?.textContent||''};},[cust,lines,pay]);
    await tick(80);await settle(app);const issue=app.call(()=>{const x=window.__tapIssue;window.__tapIssue=null;return x;});if(issue)find('الكاشير','الضغط على الصنف ماضافهوش للفاتورة',issue);return res;};
  const ids2={qt:qt?.id,fm:fm?.id};const gl=A.call(()=>db.products.find(p=>p.sku==='GL-1')?.id);
  await step('الكاشير: بيع كاش 3.5 متر قطيفة لزبون',()=>sell(C,'',[[ids2.qt,3.5]],'cash'));
  await step('الكاشير: بيع آجل 2 لوح فوم لورشة الأمل',()=>sell(C,w1?.id,[[ids2.fm,2]],'credit'));
  A.call(()=>{window.__prompts=[];window.promptBox=async(...a)=>{window.__prompts.push(String(a[0]||'').slice(0,120));return '1.5';};});
  await step('المالك: بيع 1.5 كيلو غرا لورشة النور من رصيدها',()=>sell(A,w2?.id,[[gl,1.5]],'credit'));
  console.log('prompts',JSON.stringify(A.call(()=>window.__prompts)));
  await step('المالك: تحصيل 500 من ورشة الأمل',async()=>{await A.evalJs(`snsSettleParty('sale','${w1?.id}',{preset:{amount:500,account:'cash'}})`);try{A.call(()=>closeModal());}catch(_){}await settle();return A.call(id=>findCustomer(id).balance,w1?.id);});
  await step('المالك: سداد 1000 للمورد',async()=>{await A.evalJs(`snsSettleParty('purchase','${s1?.id}',{preset:{amount:1000,account:'cash'}})`);try{A.call(()=>closeModal());}catch(_){}await settle();return A.call(id=>findSupplier(id).balance,s1?.id);});
  await step('المالك: شراء 10 لوح فوم آجل للبيت',async()=>{A.call(([fm,s1,home])=>{invoiceForm('purchase',null,s1);invLines=[{pid:fm,qty:10,price:240,receiptAllocation:{pid:fm,quantities:{[home]:'10'}}}];renderInvLines();calcInv();
      const pm=document.getElementById('inv_pm');pm.value='credit';pm.dispatchEvent(new Event('change',{bubbles:true}));},[ids2.fm,s1?.id,home]);
    await A.evalJs('saveInvoice()');try{A.call(()=>closeModal());}catch(_){}await settle();return plain(A.call(([fm,s1])=>({bq:findProduct(fm).bq,supplier:findSupplier(s1).balance}),[ids2.fm,s1?.id]));});
  await A.sync();await C.sync();await A.evalJs('pullV2()');await C.evalJs('pullV2()');
  // 9) المطابقة
  const view=app=>plain(app.call(()=>({
    stock:Object.fromEntries(db.products.map(p=>[p.name,{qty:p.qty,bq:p.bq}])),
    customers:Object.fromEntries(db.customers.map(c=>[c.name,{balance:c.balance,ledger:snsPartyLedgerBalance('customer',c)}])),
    suppliers:Object.fromEntries(db.suppliers.map(c=>[c.name,{balance:c.balance,ledger:snsPartyLedgerBalance('supplier',c)}])),
    cash:Math.round(db.cash.filter(c=>(c.acct||'cash')==='cash').reduce((s,c)=>s+(c.type==='in'?+c.amount:-c.amount),0)*100)/100,
    trial:(()=>{const t=fatTrialBalance();return {balanced:t.balanced,d:Math.round(t.totalDebit*100)/100,c:Math.round(t.totalCredit*100)/100};})(),
    outbox:snsReadOutbox?snsReadOutbox():null})));
  const a=view(A),c=view(C);console.log('OWNER',JSON.stringify(a));
  const server=plain((await pg.query("select kind,data from public.v2_records where org_id=$1 and kind in ('products','customers','suppliers')",[ids.mainShop])).rows);
  const srv=Object.fromEntries(server.map(r=>[r.data.name,r.kind==='products'?{qty:r.data.qty,bq:r.data.bq}:{balance:r.data.balance}]));
  for(const [n,v] of Object.entries(a.stock)){if(JSON.stringify(v)!==JSON.stringify(c.stock[n]))find('المطابقة','المخزون مختلف بين المالك والكاشير: '+n,{owner:v,cashier:c.stock[n]});
    if(srv[n]&&(srv[n].qty!==v.qty))find('المطابقة','المخزون مختلف عن الخادم: '+n,{owner:v,server:srv[n]});
    const sum=r2(Object.values(v.bq||{}).reduce((s,x)=>s+(+x||0),0));if(sum!==r2(v.qty))find('المطابقة','مجموع المخازن مش مساوي الرصيد: '+n,v);}
  for(const [kind,list] of [['customers',a.customers],['suppliers',a.suppliers]])for(const [n,v] of Object.entries(list)){
    if(r2(v.balance)!==r2(v.ledger))find('الكشف','الرصيد مختلف عن الكشف: '+n,v);
    if(srv[n]&&r2(srv[n].balance)!==r2(v.balance))find('المطابقة','الرصيد مختلف عن الخادم: '+n,{owner:v.balance,server:srv[n].balance});
    if(r2((c[kind]||{})[n]?.balance)!==r2(v.balance)&&kind==='customers')find('المطابقة','الرصيد مختلف عند الكاشير: '+n,{owner:v.balance,cashier:c[kind]?.[n]});}
  // الأرقام المتوقعة بالحساب اليدوي
  const want={'قطيفة بيج':100.5-3.5,'فوم أصفر 4 سم':40-2+10,'غرا صفرا':60-1.5,'ورشة الأمل':1500+600-500,'ورشة النور':-200+105,'مصنع المحلة':3000-1000+2400,cash:5000+490+500-1000};
  const got={'قطيفة بيج':a.stock['قطيفة بيج']?.qty,'فوم أصفر 4 سم':a.stock['فوم أصفر 4 سم']?.qty,'غرا صفرا':a.stock['غرا صفرا']?.qty,'ورشة الأمل':a.customers['ورشة الأمل']?.balance,'ورشة النور':a.customers['ورشة النور']?.balance,'مصنع المحلة':a.suppliers['مصنع المحلة']?.balance,cash:a.cash};
  for(const k of Object.keys(want))if(r2(want[k])!==r2(got[k]))find('الحساب اليدوي','الرقم مش زي المتوقع: '+k,{want:want[k],got:got[k]});
  if(!a.trial.balanced)find('الميزان','ميزان المراجعة مش متوازن',a.trial);
  if(a.outbox||c.outbox)find('المزامنة','فيه حركات فاضلة مااتبعتتش',{owner:a.outbox,cashier:c.outbox});
  for(const app of apps)if(app.errors?.length)find('أخطاء','أخطاء في الصفحة',app.errors.slice(0,5));
  console.log('WANT',JSON.stringify(want));console.log('GOT ',JSON.stringify(got));
}catch(e){find('السكريبت','توقف',String(e.stack||e).split('\n').filter(l=>!/pglite/.test(l)).slice(0,8).join(' | ')+' DETAIL '+JSON.stringify({detail:e.detail,hint:e.hint,where:e.where}));}finally{console.log('\nFINDINGS',findings.length);for(const f of findings)console.log('-',f.area,'|',f.what,'|',JSON.stringify(f.detail||''));await pg.close?.();process.exit(0);}})();
