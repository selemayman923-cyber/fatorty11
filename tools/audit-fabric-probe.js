// فحص تاجر الأقمشة (مش اختبار نجاح/فشل): بيشغّل سيناريوهات على البرنامج + خادم PGlite ويطبع اللي حصل فعلًا.
const fs=require('node:fs/promises');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const out={};const note=(k,v)=>{out[k]=v;console.log(k,JSON.stringify(v));};
(async()=>{const pg=await createAccountingDatabase();const apps=[];try{
  for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  await pg.exec(await fs.readFile('tools/fixtures/stock-reservations.sql.reference','utf8'));
  for(const f of ['sns-r75-stock-integrity.sql','sns-r76-supplier-finance.sql','sns-r117-cairo-date.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  const day=(await pg.query('select current_date::text d')).rows[0].d;
  const A=createShopApp(pg,ids.owner,'manager');apps.push(A);A.day(day);A.online(true);
  A.call(()=>{snsSetActivity('upholstery');db.branches=[{id:'main',name:'الفرع الرئيسي'},{id:'home',name:'مخزن البيت'}];db.settings.activeBranch='main';
    db.products=[{id:'fm',name:'فوم أصفر',unit:'لوح',qty:60,bq:{main:40,home:20},cost:130,price:150,wholeSalePrice:140,onlinePrice:145},
      {id:'dm',name:'دمور',unit:'متر',qty:100,bq:{main:100,home:0},cost:20,price:30,allowFraction:true}];
    db.customers=[{id:'w',name:'ورشة',phone:'01100000001',balance:0},{id:'late',name:'ورشة متأخرة',phone:'01100000002',balance:0}];
    db.suppliers=[{id:'s',name:'مصنع',phone:'01200000001',balance:0}];
    db.cash=[{id:'open',type:'in',amount:50000,desc:'رصيد أول',date:today(),acct:'cash'}];
    _rebuildCustIdx();_rebuildProdIdx();window.confirmBox=async()=>true;window.fatAskAccount=async()=>'cash';});
  await A.sync();const settle=async()=>{await A.evalJs('snsWaitForSync(CURRENT_ORG)');await A.sync();};
  const sell=(cust,lines,pay)=>A.call(([cust,lines,pay])=>{go('pos');cart=lines.map(([pid,qty])=>({lid:uid(),pid,qty}));renderCart();
    const s=document.getElementById('posCustomer');s.value=cust;s.dispatchEvent(new Event('change',{bubbles:true}));
    const p=document.getElementById('posPay');p.value=pay;p.dispatchEvent(new Event('change',{bubbles:true}));
    const n=db.sales.length;posCheckout();try{closeModal();}catch(_){}const t=document.getElementById('toast')?.textContent||'';return db.sales.length>n?{no:db.sales.at(-1).no,due:db.sales.at(-1).dueAmount,total:db.sales.at(-1).total}:{blocked:t};},[cust,lines,pay]);
  const prompt=v=>A.call(v=>{window.promptBox=async()=>String(v);},v);

  // (أ) عربون/دفعة مقدمة من ورشة ثم فاتورة آجل
  prompt(1000);await A.evalJs("snsSettleParty('sale','w')");await settle();
  const credit=sell('w',[['fm',4]],'credit');await settle();
  note('advance_then_credit_sale',{sale:credit,customerBalance:A.call(()=>findCustomer('w').balance),
    openInvoiceDue:A.call(()=>db.sales.filter(s=>s.customerId==='w'&&s.dueAmount>0).map(s=>[s.no,s.dueAmount]))});
  prompt(200);await A.evalJs("snsSettleParty('sale','w')");await settle();
  note('collect_when_customer_has_credit',{customerBalance:A.call(()=>findCustomer('w').balance),openInvoiceDue:A.call(()=>db.sales.filter(s=>s.customerId==='w'&&s.dueAmount>0).map(s=>[s.no,s.dueAmount]))});

  // (ب) عرض سعر ثم السعر يتغير ثم يتحول لفاتورة
  A.call(()=>{go('pos');cart=[{lid:uid(),pid:'fm',qty:2}];renderCart();const s=document.getElementById('posCustomer');s.value='w';s.dispatchEvent(new Event('change',{bubbles:true}));posSaveAsQuote();try{closeModal();}catch(_){}});
  A.call(()=>{findProduct('fm').price=170;});
  const quote=A.call(()=>{const q=db.quotes.at(-1);convertQuote(q.id);const price=[...document.querySelectorAll('#modal input')].map(i=>i.value).filter(Boolean).slice(0,12);try{closeModal();}catch(_){}return {quotePrice:q.items[0].price,status:q.status,formValues:price};});
  note('quote_after_price_change',quote);A.call(()=>{findProduct('fm').price=150;});

  // (ج) فاتورة آجل اتأخرت عن ميعادها: البيع آجل تاني لنفس الورشة
  const old=sell('late',[['fm',2]],'credit');await settle();
  A.call(()=>{const s=db.sales.at(-1);s.dueDate='2020-01-01';save();});await settle();
  note('credit_sale_to_overdue_customer',sell('late',[['fm',1]],'credit'));await settle();
  note('aging_has_overdue',A.call(()=>{receivablesAging();return (document.getElementById('content')?.textContent||document.getElementById('modal')?.textContent||'').includes('90+');}));

  // (د) دفعة مقدمة لمورد ثم فاتورة شراء آجل
  A.call(()=>snsSupplierFinance('advance','s'));
  A.call(()=>{const f=document.querySelector('[data-supplier-finance]');f.elements.amount.value='5000';f.elements.reason.value='مقدم';});
  await A.evalJs("snsSaveSupplierFinance(document.querySelector('[data-supplier-finance]'))");await settle();
  A.call(()=>{db.purchases.push({id:'pp1',no:db.seq.purchase++,date:today(),supplierId:'s',supplierName:'مصنع',branch:'main',items:[{pid:'dm',name:'دمور',qty:100,cost:20}],total:2000,paidAmount:0,dueAmount:2000,payMethod:'credit'});});
  note('supplier_advance_then_purchase',{supplierBalance:A.call(()=>findSupplier('s').balance)});
  A.call(()=>{db.purchases=db.purchases.filter(p=>p.id!=='pp1');});

  // (هـ) مرتجع بعد ما الفاتورة اتحصّلت بالكامل: بيرجع كاش ولا رصيد للورشة؟
  const paidId=A.call(()=>{go('pos');cart=[{lid:uid(),pid:'fm',qty:2}];renderCart();const s=document.getElementById('posCustomer');s.value='w';s.dispatchEvent(new Event('change',{bubbles:true}));
    const p=document.getElementById('posPay');p.value='cash';p.dispatchEvent(new Event('change',{bubbles:true}));posCheckout();try{closeModal();}catch(_){}return db.sales.at(-1).id;});await settle();
  const cashBefore=A.call(()=>cashBalance()),balBefore=A.call(()=>findCustomer('w').balance);
  A.call(id=>{returnForm('sale',id);retLines[0].ret=1;calcRet();const r=document.getElementById('retReason');if(r){if(![...r.options].some(o=>o.value==='عيب'))r.add(new Option('عيب','عيب'));r.value='عيب';}},paidId);
  const retChoices=A.call(()=>[...document.querySelectorAll('#modal select,#modal input[type=radio]')].map(x=>x.id||x.name));
  const retWarehouse=A.call(()=>!!document.querySelector('#modal [name*=arehouse], #modal #retBranch, #modal [data-ret-warehouse]'));
  await A.evalJs('saveReturn()');try{A.call(()=>closeModal());}catch(_){}await settle();
  note('return_after_full_payment',{controls:retChoices,warehouseChoice:retWarehouse,cashOut:Math.round((cashBefore-A.call(()=>cashBalance()))*100)/100,balanceChange:A.call(()=>findCustomer('w').balance)-balBefore});

  // (و) جرد بالكسور (متر)
  note('stocktake_fraction',A.call(()=>{const f=typeof stockTakeForm==='function'||typeof snsStockTake==='function';return {fn:f,names:Object.keys(window).filter(k=>/stock[Tt]ake|StockTake|jard|inventoryCount/.test(k)).slice(0,8)};}));

  // (ز) بيع من مخزن البيت وإنت واقف على الرئيسي
  note('sell_from_other_warehouse',A.call(()=>{go('pos');cart=[];posTap('fm');const line=cart.at(-1);const hasLineBranch=!!document.querySelector('[data-line-branch], #posBranch, select[name=branch]');closeModal?.();return {lineHasBranch:!!line?.branch,posBranchPicker:hasLineBranch,stockShown:findProduct('fm').bq};}));

  // (ح) تقفيل اليوم فيه عربون وتحصيل ومرتجع
  note('day_close_lines',A.call(()=>{try{const z=typeof snsZData==='function'?snsZData(today()):null;if(z)return Object.keys(z);}catch(e){}
    const txt=(()=>{try{zReport?.();}catch(e){}return document.getElementById('modal')?.textContent||document.getElementById('content')?.textContent||'';})();
    return ['عربون','دفعة مقدمة','تحصيل','مرتجع','آجل','إنستاباي','فودافون'].filter(w=>txt.includes(w));}));
  note('errors',A.errors?.slice?.(0,5)||[]);
}finally{for(const a of apps)try{a.close();}catch(_){} await pg.close();}
await fs.writeFile('/tmp/audit-probe.json',JSON.stringify(out,null,2));process.exit(0);})().catch(e=>{console.error(e);process.exit(1);});
