// r114 — عمليات الفوضى المنظمة لمحل الأقمشة (مشتركة بين اختبار الفوضى واختبار الشهر)
const rng=seed=>()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};

const setup=()=>{
  db.products=[
   {id:'r1',name:'قطيفة ملكي',cat:'أقمشة',unit:'متر',qty:80,bq:{main:50,home:30},cost:80,price:140,upholstery:{kind:'fabric',roll:'T-7',color:'كحلي'}},
   {id:'r2',name:'شانيل تركي',cat:'أقمشة',unit:'متر',qty:12,bq:{main:12,home:0},cost:120,price:190,upholstery:{kind:'fabric',roll:'T-12',color:'بيج'}},
   {id:'r3',name:'كتان مصري',cat:'أقمشة',unit:'متر',qty:40,bq:{main:10,home:30},cost:60,price:95,upholstery:{kind:'fabric',roll:'T-3',color:'رمادي'}},
   {id:'rb',name:'فوم ريبوند ك70',cat:'إسفنج',qty:4,bq:{main:3,home:1},price:5000,cost:3000,upholstery:{kind:'foam',density:70}},
   {id:'half',name:'نص لوح فوم 18 سم',cat:'إسفنج',unit:'لوح',qty:6,bq:{main:2,home:4},price:800,cost:500},
   {id:'gl',name:'غرا تنجيد',cat:'إكسسوارات',unit:'قطعة',qty:60,bq:{main:40,home:20},cost:45,price:70},
   {id:'zp',name:'سوستة 60 سم',cat:'إكسسوارات',unit:'قطعة',qty:300,bq:{main:300,home:0},cost:3,price:6}];
  db.customers=[{id:'w1',name:'ورشة الأمل',phone:'01100000001',balance:0,creditLimit:0},{id:'w2',name:'ورشة النور',phone:'01100000002',balance:0,creditLimit:0},
    {id:'w3',name:'ورشة السلام',phone:'01100000003',balance:0,creditLimit:0}];
  db.suppliers=[{id:'s1',name:'مصنع المحلة',phone:'01200000001',balance:0}];
  db.cash=[{id:'open',type:'in',amount:5000,desc:'رصيد أول',date:today(),acct:'cash'}];
  _rebuildProdIdx();_rebuildCustIdx();
  window.promptBox=async()=>window.__answer??'';window.fatAskAccount=async()=>'cash';window.confirmBox=async()=>true;
  const wait=ms=>new Promise(r=>setTimeout(r,ms));
  const reset=()=>{try{closeModal();}catch(_){}go('pos');cart=[];window._posTipVal='';try{renderCart();}catch(_){}};
  const pickCustomer=async id=>{const input=document.getElementById('posCustSearch');const c=findCustomer(id);input.value=c.name;input.dispatchEvent(new Event('input',{bubbles:true}));
    await wait(20);const row=[...document.querySelectorAll('.sns-finder-row')].find(r=>r.dataset.id===id);if(row)snsFinderChoose(input,row);};
  const set=(id,v,ev='input')=>{const el=document.getElementById(id);if(!el)return false;el.value=v;el.dispatchEvent(new Event(ev,{bubbles:true}));return true;};
  window.__ops={
    async sale(a){reset();const p=findProduct(a.pid);if(!p)return 'skip';
      if(a.kind==='simple'){for(let i=0;i<a.n;i++)posTap(a.pid);}
      else{posTap(a.pid);await wait(10);
        if(a.kind==='fabric'){set('up_pick_mode',a.mode,'change');await wait(5);set('up_pick_amount',String(a.amount));}
        else{set('up_pick_mode','size','change');await wait(5);set('up_pick_length_unit','cm','change');set('up_pick_width',String(a.w));set('up_pick_length',String(a.l));set('up_pick_height',String(a.h));
          if(a.disc){set('up_pick_disc_type','amount','change');set('up_pick_discount',String(a.disc));}}
        await wait(5);const add=document.getElementById('up_pick_add');if(!add||add.disabled){closeModal();return 'rejected-picker';}add.click();await wait(10);}
      if(!cart.length)return 'rejected-empty';
      if(a.pay!=='cash')await pickCustomer(a.cust);
      set('posPay',a.pay,'change');try{posPayChanged();}catch(_){}
      if(a.pay==='partial'){set('posPartialPaid',String(a.paid));}
      const before=db.sales.length;await posCheckout();await wait(20);try{closeModal();}catch(_){}
      return db.sales.length>before?'sold #'+db.sales.at(-1).no+' '+db.sales.at(-1).total:'rejected-checkout';},
    async ret(a){const live=db.sales.filter(s=>!s.voided);if(!live.length)return 'skip';const s=live[Math.floor(a.r*live.length)];
      reset();returnForm('sale',s.id);await wait(10);const inputs=[...document.querySelectorAll('#modal input[type=number]')];
      const input=inputs.find(i=>+i.max>0);if(!input){closeModal();return 'nothing-to-return';}
      const max=+input.max;const q=a.over?max+1:Math.max(0.5,Math.round(max*a.f*2)/2);input.value=String(Math.min(q,a.over?q:max));input.dispatchEvent(new Event('input',{bubbles:true}));
      const before=db.returns.length;try{saveReturn();}catch(e){return 'ret-error '+e.message;}await wait(10);try{closeModal();}catch(_){}
      return db.returns.length>before?'returned '+q+' of #'+s.no:'rejected-return';},
    async voidSale(a){const live=db.sales.filter(s=>!s.voided&&!(db.returns||[]).some(r=>r.refId===s.id));if(!live.length)return 'skip';const s=live[Math.floor(a.r*live.length)];
      window.__answer='تصحيح فوضى';reset();await snsVoidSaleReview(s.id);await wait(10);try{closeModal();}catch(_){}return s.voided?'voided #'+s.no:'rejected-void';},
    async transfer(a){const p=findProduct(a.pid);const from=a.from,to=from==='main'?'home':'main';reset();
      stockTransferForm(a.pid,null,null,from);window._tfRows=[{pid:a.pid,qty:a.qty}];set('tf_to',to,'change');
      const before=JSON.stringify(p.bq);await fatTfConfirm();await wait(10);try{closeModal();}catch(_){}return JSON.stringify(p.bq)!==before?`moved ${a.qty} ${a.pid} ${from}→${to}`:'rejected-transfer';},
    async count(a){reset();go('products');stockCountForm();await wait(10);const p=findProduct(a.pid);const here=+(p.bq.main||0);
      const actual=Math.max(0,Math.round((here+a.diff)*2)/2);if(!set('cnt_'+a.pid,String(actual))){closeModal();return 'skip';}
      snsReviewStockCount();await wait(10);const post=document.getElementById('snsPostCountReview');if(!post){closeModal();return 'no-diff';}post.click();await wait(20);try{closeModal();}catch(_){}
      return 'counted '+a.pid+' '+here+'→'+actual;},
    async collect(a){const c=findCustomer(a.cust);if(!(c.balance>0))return 'skip';window.__answer=String(Math.max(1,Math.round(c.balance*a.f)));reset();
      const before=c.balance;await snsSettleParty('sale',a.cust);await wait(10);try{closeModal();}catch(_){}return c.balance<before?'collected '+(before-c.balance):'rejected-collect';},
    async purchase(a){reset();go('purchases');invoiceForm('purchase',null,'s1');invLines=[{pid:a.pid,qty:a.qty,price:a.price,receiptAllocation:{pid:a.pid,quantities:{main:String(a.main),home:String(a.qty-a.main)}}}];
      renderInvLines();calcInv();set('inv_pm',a.pay,'change');const before=db.purchases.length;try{await saveInvoice();}catch(e){return 'pur-error '+e.message;}await wait(20);try{closeModal();}catch(_){}
      return db.purchases.length>before?'bought '+a.qty+' '+a.pid:'rejected-purchase';},
    async expense(a){reset();go('expenses');expenseForm();set('e_amt',String(a.amount));const before=db.expenses.length;saveExpense();await wait(10);try{closeModal();}catch(_){}
      return db.expenses.length>before?'expense '+a.amount:'rejected-expense';},
    // r118: مرتجع من غير فاتورة (بيع: فلوس أو خصم من الورشة) ومرتجع للمورد من غير فاتورة
    async freeReturn(a){reset();window.confirmBox=async()=>true;
      snsFreeReturnForm(a.kind);await wait(5);if(!document.querySelector('[data-free-return]'))return 'rejected-form';
      snsFreeRetAdd(a.pid);const line=snsFreeRet.lines.find(l=>l.pid===a.pid);if(!line){closeModal();return 'skip';}line.qty=a.qty;
      const set=(id,v)=>{const e=document.getElementById(id);e.value=v;e.dispatchEvent(new Event('change',{bubbles:true}));};
      if(a.kind==='purchase'){const s=db.suppliers[0];if(!s){closeModal();return 'skip';}set('fr_party',s.id);}else if(a.mode==='credit')set('fr_party',a.cust);
      set('fr_wh',a.wh);set('fr_mode',a.mode);document.getElementById('fr_reason').value='فوضى r118';snsFreeRetRender();
      const before=db.returns.length;await snsSaveFreeReturn();await wait(10);try{closeModal();}catch(_){}
      return db.returns.length>before?'free-'+a.kind+'-'+a.mode:'rejected-free';},
    // r117: صنف عادي بكسور (r115) — 1.5 غرا أو 2.5 سوستة
    async fraction(a){reset();const p=findProduct(a.pid);if(!p)return 'skip';posTap(a.pid);await wait(10);const line=cart.at(-1);if(!line)return 'rejected-empty';
      window.__answer=String(a.qty);await snsCartQtyEdit(line.lid);await wait(5);
      if(a.pay!=='cash')await pickCustomer(a.cust);set('posPay',a.pay,'change');try{posPayChanged();}catch(_){}
      const before=db.sales.length;await posCheckout();await wait(20);try{closeModal();}catch(_){}
      return db.sales.length>before?'sold-fraction '+db.sales.at(-1).items.map(i=>i.qty).join('+'):'rejected-fraction';},
    // r117: ورشة مش عليها حاجة بتدفع مقدم (r116)
    async advance(a){const ok=db.customers.filter(x=>!(x.balance>0));if(!ok.length)return 'skip';const c=ok[Math.floor(a.r*ok.length)];a.cust=c.id;reset();const before=c.balance;
      await snsSettleParty('sale',a.cust,{preset:{amount:a.amount,account:'cash'}});await wait(10);try{closeModal();}catch(_){}
      return r2(before-c.balance)===a.amount?'advance '+a.amount:'rejected-advance';},
    // r117: رد كل اللي ليها (تصفية من غير فرق — مابيحتاجش الخادم)
    async refund(a){let ok=db.customers.filter(x=>x.balance<0);
      // مفيش ورشة ليها فلوس؟ ورشة تدفع مقدم الأول، وبعدين المحل يرجّعهولها
      if(!ok.length){const r=await window.__ops.advance({r:a.r,amount:200});if(!String(r).startsWith('advance'))return 'skip';ok=db.customers.filter(x=>x.balance<0);}
      const c=ok[Math.floor(a.r*ok.length)];a.cust=c.id;if(cashBalance()<-c.balance)return 'skip';reset();window.snsPBReady=()=>true;window.snsPBAllowed=async()=>true;
      snsSettleAccount('customers',a.cust);await wait(10);const f=document.querySelector('[data-settle-account]');if(!f)return 'rejected-refund-form';
      f.elements.mode.value='refund';f.elements.mode.dispatchEvent(new Event('change',{bubbles:true}));await wait(5);
      if(f.elements.amount){f.elements.amount.value=String(-c.balance);}f.elements.reason.value='رد رصيد الورشة';f.dispatchEvent(new Event('input',{bubbles:true}));
      const before=c.balance;await snsSaveSettleAccount(f);await wait(10);try{closeModal();}catch(_){}
      return Math.abs(c.balance)<0.005&&before<0?'refunded '+(-before):'rejected-refund';},
    // r117: تصفية بدفع الرصيد كله (من غير خصم — مابيحتاجش الخادم)
    async settleFull(a){const ok=db.customers.filter(x=>x.balance>0);if(!ok.length)return 'skip';const c=ok[Math.floor(a.r*ok.length)];a.cust=c.id;reset();window.snsPBReady=()=>true;window.snsPBAllowed=async()=>true;
      snsSettleAccount('customers',a.cust);await wait(10);const f=document.querySelector('[data-settle-account]');if(!f)return 'rejected-settle-form';
      f.elements.mode.value='settle';f.elements.mode.dispatchEvent(new Event('change',{bubbles:true}));await wait(5);
      f.elements.paid.value=String(c.balance);f.elements.reason.value='تصفية الحساب';f.dispatchEvent(new Event('input',{bubbles:true}));
      const before=c.balance;await snsSaveSettleAccount(f);await wait(10);try{closeModal();}catch(_){}
      return Math.abs(c.balance)<0.005?'settled '+before:'rejected-settle';},
    async oversell(a){const p=findProduct(a.pid);const snap=JSON.stringify({p:db.products,s:db.sales,c:db.customers,cash:db.cash});reset();posTap(a.pid);await wait(10);
      if(upholsteryKind(p)==='fabric'){set('up_pick_mode','fabric_cm','change');await wait(5);set('up_pick_amount',String((+p.bq.main||0)*100+500));await wait(5);
        const add=document.getElementById('up_pick_add');if(add&&!add.disabled)add.click();await wait(10);try{closeModal();}catch(_){}}
      else if(cart.length){cart[0].qty=(+p.bq.main||0)+5;try{renderCart();}catch(_){}}
      if(cart.length){try{await posCheckout();}catch(_){}await wait(20);try{closeModal();}catch(_){}}
      const same=JSON.stringify({p:db.products,s:db.sales,c:db.customers,cash:db.cash})===snap;reset();return same?'blocked-oversell':'OVERSOLD';},
  };
  go('pos');
};

const plan=(r,i)=>{
  const pick=a=>a[Math.floor(r()*a.length)];const roll=r();
  const fabric=pick(['r1','r2','r3']);
  if(roll<0.30)return ['sale',{kind:'fabric',pid:fabric,mode:pick(['fabric_cm','m','yd']),amount:pick([50,120,275,350,1,2.5,3]),pay:pick(['cash','credit','partial']),paid:pick([20,100,150]),cust:pick(['w1','w2','w3'])}];
  if(roll<0.40)return ['sale',{kind:'foam',pid:'rb',w:pick([60,90,120]),l:pick([100,190,200]),h:pick([5,10,20]),disc:pick([0,0,50,100]),pay:pick(['cash','credit']),cust:pick(['w1','w2'])}];
  if(roll<0.55)return ['sale',{kind:'simple',pid:pick(['gl','zp','half']),n:1+Math.floor(r()*3),pay:pick(['cash','credit','partial']),paid:10,cust:pick(['w1','w2','w3'])}];
  if(roll<0.65)return ['ret',{r:r(),f:r(),over:r()<0.2}];
  if(roll<0.69)return ['voidSale',{r:r()}];
  if(roll<0.75)return ['transfer',{pid:pick(['r1','r3','gl','half']),from:pick(['main','home']),qty:pick([1,2.5,5,500])}];
  if(roll<0.80)return ['count',{pid:pick(['r1','r2','gl','zp']),diff:pick([-1,-0.5,0.5,2])}];
  if(roll<0.86)return ['collect',{cust:pick(['w1','w2','w3']),f:pick([0.3,0.5,1])}];
  if(roll<0.91)return ['purchase',{pid:pick(['r1','r2','gl','rb']),qty:pick([4,10]),main:pick([0,2,4]),price:pick([70,85,110]),pay:pick(['cash','credit'])}];
  if(roll<0.93)return ['expense',{amount:pick([20,50,120])}];
  if(roll<0.94)return ['oversell',{pid:pick(['r2','gl'])}];
  // r117: الكسور، والمقدم، ورد الفلوس، والتصفية
  if(roll<0.955)return ['freeReturn',{kind:pick(['sale','sale','purchase']),pid:pick(['gl','zp','r1','st']),qty:pick([1,2,1.5]),wh:pick(['main','home']),mode:pick(['refund','credit']),cust:pick(['w1','w2','w3'])}];
  if(roll<0.965)return ['fraction',{pid:pick(['gl','zp','half']),qty:pick([1.5,2.5,0.5,3.25]),pay:pick(['cash','credit']),cust:pick(['w1','w2','w3'])}];
  if(roll<0.98)return ['advance',{r:r(),amount:pick([100,250])}];
  if(roll<0.99)return ['refund',{r:r()}];
  return ['settleFull',{r:r()}];
};

module.exports={rng,setup,plan};
