const { test, expect } = require('@playwright/test');
test.use({ serviceWorkers: 'block', timezoneId: 'Africa/Cairo' });
// r126 — الناقص من فحص الأقمشة. المنطق متختبر في tools/test-*-r126.js
async function openShop(page){
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.route(/^https?:\/\/(?!localhost[:/])/,route=>route.abort());
  await page.addInitScript(()=>{localStorage.setItem('fat_mode','online');localStorage.setItem('fat_nav_nudged','1');});
  await page.route('**/vendor/supabase.min.js',route=>route.fulfill({contentType:'application/javascript',
    body:"window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})}})};"}));
  await page.goto('/index.html');await expect(page.locator('#landing')).toBeVisible();
  await page.evaluate(()=>{hideLanding();hideAuthScreen();migrate();snsSetActivity('upholstery');
    Object.assign(db.settings,{company:'أقمشة النور',role:'manager',cashierMustShift:false,termsAccepted:true,_guideShown:true,activeBranch:'main',vat:0});
    db.branches=[{id:'main',name:'الفرع الرئيسي'},{id:'home',name:'مخزن البيت'}];SUB={plan:'pro',status:'active'};
    db.products=[{id:'fm',name:'فوم أصفر',unit:'لوح',qty:50,bq:{main:40,home:10},cost:130,price:150}];
    db.customers=[{id:'w',name:'ورشة الأمل',phone:'01100000000',balance:0},{id:'late',name:'ورشة متأخرة',phone:'01100000001',balance:150}];
    const sale=(id,no,cid,name,total,due,dueDate,pm)=>({id,no,date:today(),ts:new Date().toISOString(),sub:total,disc:0,vat:0,vatP:0,customerId:cid,customerName:name,total,paidAmount:total-due,dueAmount:due,dueDate,payMethod:pm,branch:'main',acct:'cash',
      items:[{pid:'fm',name:'فوم أصفر',qty:total/150,price:150,cost:130}],posting:{date:today(),lines:[{code:'1100',debit:total-due,credit:0},{code:'1300',debit:due,credit:0},{code:'4100',debit:0,credit:total}]}});
    db.sales=[sale('s1',1,'w','ورشة الأمل',600,0,'','cash'),sale('s2',2,'late','ورشة متأخرة',150,150,'2020-01-01','credit')];
    db.cash=[{id:'open',type:'in',amount:5000,note:'رصيد أول',date:today(),acct:'cash'}];
    window.__realConfirm=window.confirmBox;window.confirmBox=async()=>true;_rebuildCustIdx();_rebuildProdIdx();applyBrand();applyLang();go('sales');});
  return errors;
}
const shots=async(page,name,locator)=>{
  for(const [w,theme] of [[390,'light'],[390,'dark'],[1280,'light'],[1280,'dark']]){
    await page.setViewportSize({width:w,height:w===390?844:900});
    await page.evaluate(t=>{document.body.classList.toggle('dark',t==='dark');document.getElementById('toast').className='toast';},theme);await page.waitForTimeout(120);
    await (locator||page).screenshot({path:`review-evidence/r126-${name}-${w}-${theme}.png`});
  }
  await page.evaluate(()=>document.body.classList.remove('dark'));await page.setViewportSize({width:390,height:844});
};
const english=async locator=>(await locator.innerText()).match(/[A-Za-z]{2,}/g)||[];
const big=async locator=>{for(const el of await locator.all()){if(!await el.isVisible())continue;const b=await el.boundingBox();expect(b.height).toBeGreaterThanOrEqual(43.5);}};

test('return on a paid invoice offers cash or credit on account',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{returnForm('sale','s1');retLines[0].ret=1;calcRet();});
  const box=page.locator('[data-return-credit]');await expect(box).toContainText('خليه رصيد على حسابه');
  expect(await english(page.locator('#modal'))).toEqual([]);
  await big(box.locator('label'));
  await shots(page,'return-credit',page.locator('#modal'));
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
  expect(errors).toEqual([]);
});

test('credit sale to a workshop with overdue invoices asks first',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{window.confirmBox=window.__realConfirm;go('pos');cart=[{lid:uid(),pid:'fm',qty:1}];renderCart();
    const s=document.getElementById('posCustomer');s.value='late';s.dispatchEvent(new Event('change',{bubbles:true}));
    const p=document.getElementById('posPay');p.value='credit';p.dispatchEvent(new Event('change',{bubbles:true}));});
  await page.evaluate(()=>{window.__n=db.sales.length;posCheckout();});
  const dialog=page.locator('#confirmBg.open, .sns-confirm, [role=alertdialog], #modalBg.open').first();
  await expect(page.getByText('تكمل البيع آجل برضه؟')).toBeVisible();
  expect(await page.evaluate(()=>db.sales.length-window.__n)).toBe(0);
  await shots(page,'overdue-confirm');
  expect(errors).toEqual([]);
});

test('deliver later: clear name and a printable delivery note with delivered and remaining',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{
    db.heldSales=[{id:'hold-abc12345',type:SNS_STOCK_HOLD,status:'active',branch:'main',at:new Date().toISOString(),expiresAt:'2099-01-31T00:00:00Z',
      customerId:'w',customerName:'ورشة الأمل',items:[{pid:'fm',qty:10,price:150},{pid:'fm',qty:2,price:150}],remaining:[4,2],stock:[{pid:'fm',qty:6}],
      deposit:{amount:500,account:'cash',cashId:'dep'},depositApplied:300}];
    db.sales.push({id:'s9',no:9,date:today(),ts:new Date().toISOString(),customerId:'w',customerName:'ورشة الأمل',total:900,sub:900,disc:0,vat:0,vatP:0,paidAmount:900,dueAmount:0,payMethod:'cash',branch:'main',stockHoldId:'hold-abc12345',stockHoldAdvance:300,items:[{pid:'fm',name:'فوم أصفر',qty:6,price:150,cost:130}]});
    go('pos');});
  await expect(page.locator('#topActions')).toContainText('حجز وتسليم بعدين');
  await page.evaluate(()=>snsStockHoldList());
  await expect(page.locator('[data-hold-explain]')).toContainText('هيستلمها بعدين أو على دفعات');
  await page.evaluate(()=>snsStockHoldDetails('hold-abc12345'));
  await page.getByRole('button',{name:/إذن تسليم/}).click();
  const note=page.locator('[data-delivery-note]');
  await expect(note).toContainText('إذن تسليم');await expect(note).toContainText('ورشة الأمل');
  const cells=await note.locator('tbody tr').first().locator('td').allInnerTexts();
  expect(cells.slice(1)).toEqual(['10','6','4']);
  await expect(note).toContainText('#9');await expect(note).toContainText('العربون');await expect(note).toContainText('الفاضل محجوز للعميل لحد');
  expect(await english(page.locator('#modal'))).toEqual([]);
  await big(page.locator('#modal .modal-f button'));
  await shots(page,'delivery-note',page.locator('#modal'));
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
  expect(errors).toEqual([]);
});

test('sale return can go into another warehouse: clear picker and hint',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>returnForm('sale','s1'));
  const field=page.locator('[data-sale-return-warehouse]');
  await expect(field).toContainText('البضاعة المرتجعة تدخل مخزن');
  await expect(page.locator('#snsSaleReturnWarehouseHint')).toContainText('نفس مخزن الفاتورة');
  await page.locator('#snsSaleReturnWarehouse').selectOption('home');
  await expect(page.locator('#snsSaleReturnWarehouseHint')).toContainText('البضاعة هتدخل «مخزن البيت»');
  expect(await english(page.locator('#modal'))).toEqual([]);
  expect((await page.locator('#snsSaleReturnWarehouse').boundingBox()).height).toBeGreaterThanOrEqual(44);
  await shots(page,'sale-return-warehouse',page.locator('#modal'));
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
  expect(errors).toEqual([]);
});

test('quotes: validity in the list and a price-change notice before converting',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{
    db.quotes=[{id:'q1',no:1,date:today(),validDays:7,validUntil:snsDateAddDays(today(),7),customerId:'w',customerName:'ورشة الأمل',items:[{pid:'fm',name:'فوم أصفر',qty:2,price:150,listPrice:150}],sub:300,disc:0,vat:0,vatP:0,total:300,status:'open'},
      {id:'q2',no:2,date:snsDateAddDays(today(),-10),validDays:7,validUntil:snsDateAddDays(today(),-3),customerId:'w',customerName:'ورشة الأمل',items:[{pid:'fm',name:'فوم أصفر',qty:1,price:150,listPrice:150}],sub:150,disc:0,vat:0,vatP:0,total:150,status:'open'}];
    findProduct('fm').price=170;go('quotes');});
  await expect(page.locator('[data-quote-valid]')).toContainText('لحد');
  await expect(page.locator('[data-quote-expired]')).toContainText('انتهى');
  await shots(page,'quotes-validity');
  await page.evaluate(()=>viewQuote('q1'));
  await expect(page.locator('[data-quote-price-change]')).toContainText('في العرض 150.00');
  await expect(page.locator('[data-quote-validity]')).toContainText('العرض ساري لحد');
  expect(await english(page.locator('#modal'))).toEqual([]);
  await shots(page,'quote-price-change',page.locator('#modal'));
  await page.evaluate(()=>{closeModal();window.confirmBox=window.__realConfirm;convertQuote('q2');});
  await expect(page.locator('#dlg')).toContainText('العرض انتهى يوم');
  await expect(page.locator('#dlg')).toContainText('بأسعار العرض زي ما هي');
  await shots(page,'quote-convert-ask',page.locator('#dlg'));
  await page.locator('#dlgNo').click();
  expect(await page.evaluate(()=>db.quotes.find(q=>q.id==='q2').status)).toBe('open');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
  expect(errors).toEqual([]);
});

test('transfer request: the cashier asks the owner, and the owner sees a bar of waiting requests',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{db.products.push({id:'zz',name:'فوم كحلي',unit:'لوح',qty:6,bq:{main:0,home:6},cost:130,price:150});_rebuildProdIdx();
    CURRENT_ORG='org-1';CURRENT_UID='u-1';CURRENT_ROLE='cashier';V2_READY=true;
    sb.rpc=async(name)=>({data:name==='sns_warehouse_request'?[{id:'r1',status:'pending',product_id:'zz',quantity:4,source_branch:'home',target_branch:'main'}]:null,error:null});
    go('pos');posTap('zz');});
  await expect(page.locator('[data-request-transfer]')).toHaveText('📨 اطلب تحويل من صاحب المحل');
  await expect(page.locator('[data-request-hint]')).toContainText('البيع مابيخصمش من المخزن التاني لوحده');
  expect(await english(page.locator('#modal'))).toEqual([]);
  await big(page.locator('#modal [data-request-transfer]'));
  await shots(page,'transfer-ask',page.locator('#modal'));
  await page.evaluate(()=>{closeModal();CURRENT_ROLE='manager';snsOwnerRequests={org:'',count:-1,rows:[],at:0,busy:false};});
  await page.evaluate(()=>snsPollOwnerRequests(true));await page.evaluate(()=>go('pos'));
  const bar=page.locator('#snsOwnerRequestsBar');
  await expect(bar).toContainText('1 طلب تحويل مستني موافقتك');await expect(bar).toContainText('فوم كحلي 4 لوح من مخزن البيت');
  await big(bar.locator('button'));
  await shots(page,'owner-requests-bar',bar);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
  expect(errors).toEqual([]);
});

test('cheques: agenda screen, receive form, due alert on the dashboard',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{db.suppliers=[{id:'s',name:'مصنع المحلة',phone:'01200000001',balance:1500}];db.banks=[{id:'b1',name:'بنك مصر',opening:0}];
    const d=n=>{const x=new Date(today()+'T00:00:00Z');x.setUTCDate(x.getUTCDate()+n);return x.toISOString().slice(0,10);};
    const add=(dir,ref,no,amount,due)=>db.cash.push({id:'c'+no,date:today(),ts:new Date().toISOString(),type:dir==='in'?'in':'out',amount,acct:'cheques',ref,cashPurpose:dir==='in'?'customerReceipt':'supplierPayment',
      note:'شيك رقم '+no,cheque:{dir,no,bank:'بنك القاهرة',due:d(due)},postingLines:dir==='in'?[snsPostingLine('1150',amount),snsPostingLine('1300',-amount)]:[snsPostingLine('2100',amount),snsPostingLine('2150',-amount)]});
    add('in','w','1001',600,1);add('in','late','1002',300,12);add('out','s','5001',250,5);go('cheques');});
  await expect(page.locator('[data-cheques-in]')).toHaveText('900.00 ج.م');
  await expect(page.locator('[data-cheques-out]')).toHaveText('250.00 ج.م');
  await expect(page.locator('tr[data-cheque]')).toHaveCount(3);
  await expect(page.locator('tr[data-cheque="c1001"]')).toContainText('فاضل 1 يوم');
  expect(await english(page.locator('#content'))).toEqual([]);
  await big(page.locator('[data-cheque-act]'));
  await shots(page,'cheques');
  await page.evaluate(()=>snsChequeForm('in'));
  await expect(page.locator('[data-cheque-form]')).toContainText('حساب الورشة هيقل بالمبلغ دلوقتي');
  expect(await english(page.locator('#modal'))).toEqual([]);
  await shots(page,'cheque-form',page.locator('#modal'));
  await page.evaluate(()=>{closeModal();go('dashboard');});
  await expect(page.locator('[data-cheque-alert]')).toContainText('1 شيك مستحق خلال يومين');
  await big(page.locator('[data-cheque-alert] button'));
  await shots(page,'cheque-alert',page.locator('#snsChequeAlertBar'));
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
  expect(errors).toEqual([]);
});

test('short delivery: enter what arrived, the difference fills a supplier return',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{db.suppliers=[{id:'s',name:'مصنع المحلة',phone:'01200000001',balance:1000}];
    db.products.push({id:'gl',name:'غرا',unit:'كيلو',qty:25,bq:{main:25,home:0},cost:40,price:70,allowFraction:true});_rebuildProdIdx();
    db.purchases=[{id:'p1',no:1,date:today(),ts:new Date().toISOString(),supplierId:'s',supplierName:'مصنع المحلة',branch:'main',items:[{pid:'gl',name:'غرا',qty:25,price:40,lineId:'l1'}],sub:1000,disc:0,vat:0,vatP:0,total:1000,paidAmount:0,dueAmount:1000,payMethod:'credit',
      posting:{date:today(),lines:[{code:'1400',debit:1000,credit:0},{code:'2100',debit:0,credit:1000}]}}];
    viewInvoice('purchase','p1');});
  await page.locator('[data-purchase-shortage]').click();
  await expect(page.locator('[data-shortage]')).toContainText('اكتب اللي وصل فعلاً');
  await page.locator('[data-shortage] [data-line="0"]').fill('23.5');
  expect(await english(page.locator('#modal'))).toEqual([]);
  await shots(page,'shortage-form',page.locator('#modal'));
  await page.getByRole('button',{name:'احسب الفرق'}).click();
  await expect(page.locator('[data-shortage-note]')).toContainText('الفرق اتحط في خانة «إرجاع»');
  await expect(page.locator('#retReason')).toHaveValue('فرق وزن/نقص من المورد');
  await expect(page.locator('#modal .inv-items input[type=number]').first()).toHaveValue('1.5');
  await shots(page,'shortage-return',page.locator('#modal'));
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
  expect(errors).toEqual([]);
});

test('count while selling: the row says how much sold during the count',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{go('stocktake');stkSet('fm',35);const p=findProduct('fm');p.bq.main=37;p.qty=47;views.stocktake();});
  await expect(page.locator('[data-stk-moved]')).toContainText('اتباع أثناء العد 3 · دلوقتي 37');
  expect(await english(page.locator('#content'))).toEqual([]);
  await shots(page,'count-while-selling',page.locator('#content table').first());
  expect(errors).toEqual([]);
});

test('savings circles: screen, new circle form, instalment alert',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{db.settings.savingsCircles=[{id:'c1',name:'جمعية الحاج محمود',amount:1000,months:10,turn:3,start:today().slice(0,7),day:+today().slice(8,10)}];
    db.cash.push({id:'cp1',date:today(),type:'out',amount:1000,acct:'cash',circle:{id:'c1',kind:'pay',month:1},note:'قسط جمعية',postingLines:[snsPostingLine('1160',1000),snsPostingLine('1100',-1000)]});
    go('circles');});
  await expect(page.locator('[data-circle-paid]')).toContainText('1,000.00');
  await expect(page.locator('[data-circle-pay]')).toContainText('ادفع قسط شهر 2');
  expect(await english(page.locator('#content'))).toEqual([]);
  await big(page.locator('[data-circle-pay],[data-circle-payout]'));
  await shots(page,'circles');
  await page.evaluate(()=>snsCircleForm());
  expect(await english(page.locator('#modal'))).toEqual([]);
  await shots(page,'circle-form',page.locator('#modal'));
  await page.evaluate(()=>{closeModal();const c=db.settings.savingsCircles[0];c.start=today().slice(0,7);db.cash=db.cash.filter(r=>r.id!=='cp1');go('dashboard');});
  await expect(page.locator('#snsCircleAlertBar')).toContainText('قسط «جمعية الحاج محمود»');
  await shots(page,'circle-alert',page.locator('#snsCircleAlertBar'));
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
  expect(errors).toEqual([]);
});

test('printing a quote prints the quote itself, with the shop name',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{db.quotes=[{id:'q1',no:3,date:today(),validDays:7,validUntil:snsDateAddDays(today(),7),customerId:'w',customerName:'ورشة الأمل',items:[{pid:'fm',name:'فوم أصفر',qty:4,price:150,listPrice:150}],sub:600,disc:0,vat:0,vatP:0,total:600,status:'open'}];
    go('quotes');viewQuote('q1');});
  await page.emulateMedia({media:'print'});
  const printed=await page.evaluate(()=>({list:document.getElementById('content').getClientRects().length,
    area:document.getElementById('printArea').getClientRects().length,text:document.getElementById('printArea').innerText}));
  expect(printed.list).toBe(0);expect(printed.area).toBeGreaterThan(0);
  expect(printed.text).toContain('أقمشة النور');expect(printed.text).toContain('عرض سعر #3');expect(printed.text).toContain('فوم أصفر');
  await page.waitForTimeout(400);await page.pdf({path:'review-evidence/r126-quote-print-A4.pdf',format:'A4',printBackground:true});
  await page.emulateMedia({media:'screen'});
  expect(errors).toEqual([]);
});

test('dates read the same way (2026-12-26) on every screen and printed document',async({page})=>{
  const errors=await openShop(page);
  const found=await page.evaluate(async()=>{db.settings.phone='010';db.suppliers=[{id:'s',name:'مصنع',phone:'012',balance:100,openingBalance:100,openingDate:'2026-12-01'}];
    db.sales[0].dueDate='2026-12-20';
    db.quotes=[{id:'q1',no:3,date:today(),validDays:7,validUntil:snsDateAddDays(today(),7),customerId:'w',customerName:'ورشة الأمل',items:[{pid:'fm',name:'فوم أصفر',qty:4,price:150,listPrice:150}],sub:600,disc:0,vat:0,vatP:0,total:600,status:'open'}];
    db.heldSales=[{id:'h1',type:SNS_STOCK_HOLD,status:'active',branch:'main',at:new Date().toISOString(),expiresAt:'2027-01-31T00:00:00Z',customerId:'w',customerName:'ورشة الأمل',items:[{pid:'fm',qty:10,price:150}],remaining:[6],stock:[{pid:'fm',qty:6}],deposit:{amount:500,account:'cash'},depositApplied:300}];
    db.settings.savingsCircles=[{id:'c1',name:'جمعية',amount:500,months:10,turn:3,start:today().slice(0,7),day:1}];
    go('cheques');snsChequeForm('in');const f=document.querySelector('[data-cheque-form]');f.elements.party.value='w';f.elements.no.value='1';f.elements.amount.value='600';f.elements.due.value='2027-01-05';await snsSaveCheque(f);
    const iso=/\d{4}-\d{2}-\d{2}/,ar=/[\u0600-\u06FF]/;const out=new Set();
    const scan=label=>{for(const root of [document.getElementById('content'),document.getElementById('modal')]){if(!root)continue;const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);let n;
      while(n=w.nextNode()){const t=n.textContent;const m=t.match(iso);if(!m)continue;const at=t.indexOf(m[0]);if(t[at-1]==='\u2066')continue;
        let el=n.parentElement,ok=false;while(el&&el!==root){if(el.tagName==='BDI'||el.getAttribute('dir')==='ltr'){ok=true;break;}el=el.parentElement;}if(ok)continue;
        const block=n.parentElement.closest('td,th,p,div,li,span,label,small,b')||n.parentElement;if(ar.test(t)||ar.test(block.textContent.replace(t,'')))out.add(label+' :: '+block.textContent.replace(/\s+/g,' ').trim().slice(0,80));}}};
    for(const v of ['dashboard','sales','customers','returns','quotes','treasury','cheques','circles','stocktake','zreport','aging','branchStock'])try{go(v);scan(v);}catch(e){out.add('ERR '+v);}
    for(const [k,f] of [['sale',()=>viewInvoice('sale','s1')],['quote',()=>viewQuote('q1')],['statement',()=>statement('customer','w')],['supStatement',()=>statement('supplier','s')],['hold',()=>snsStockHoldDetails('h1')],['delivery',()=>snsDeliveryNote('h1')]])
      try{f();scan(k);closeModal();}catch(e){out.add('ERR '+k);}
    return [...out];});
  expect(found).toEqual([]);
  expect(errors).toEqual([]);
});
