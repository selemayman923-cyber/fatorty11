const { test, expect } = require('@playwright/test');
test.use({ serviceWorkers: 'block' });

async function openShop(page,{realDialogs=false}={}){
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.route(/^https?:\/\/(?!localhost[:/])/,route=>route.abort());
  await page.addInitScript(()=>{localStorage.setItem('fat_mode','online');localStorage.setItem('fat_nav_nudged','1');});
  await page.route('**/vendor/supabase.min.js',route=>route.fulfill({contentType:'application/javascript',
    body:"window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})}})};"}));
  await page.goto('/index.html');await expect(page.locator('#landing')).toBeVisible();
  await page.evaluate(realDialogs=>{hideLanding();hideAuthScreen();migrate();snsSetActivity('upholstery');
    Object.assign(db.settings,{company:'أقمشة النور',role:'manager',cashierMustShift:false,termsAccepted:true,_guideShown:true,activeBranch:'main',vat:0});
    db.branches=[{id:'main',name:'المحل'},{id:'home',name:'مخزن البيت'}];SUB={plan:'pro',status:'active'};
    db.customers=[{id:'c1',name:'ورشة الأمل',phone:'01100000000',address:'المنصورة',balance:300}];
    db.products=[{id:'k',name:'قطيفة',cat:'أقمشة',qty:100,bq:{main:100},price:140,cost:80,unit:'متر',upholstery:{kind:'fabric',roll:'T-1',color:'كحلي'}},
      {id:'m',name:'مخدة',cat:'عام',qty:50,bq:{main:50},price:50,cost:30,unit:'قطعة'}];
    if(!realDialogs)window.confirmBox=async()=>true;_rebuildProdIdx();_rebuildCustIdx();applyBrand();applyLang();go('pos');},realDialogs);
  return errors;
}
async function addFabric(page,metres){
  await page.locator('.pos-card[data-pid="k"]').click();
  await page.locator('#up_pick_amount').fill(String(metres));
  await page.locator('#up_pick_add').click();
}
async function sellOnCredit(page,{paid=0}={}){
  await page.locator('#posCustSearch').fill('ورشة');
  await page.locator('.sns-finder-row').first().click();
  await page.locator('#posPay').selectOption(paid?'partial':'credit');
  if(paid)await page.locator('#posPartialPaid').fill(String(paid));
  await page.locator('#posCheckoutBtn').click();
  await expect(page.locator('#modal .sns-credit-doc')).toBeVisible();
}

test('after a credit sale the till goes back to a cash customer even when the shop has a single customer',async({page})=>{
  const errors=await openShop(page);
  await addFabric(page,2);
  await sellOnCredit(page);
  await page.locator('#modalBg.open .modal-f button:has-text("إغلاق")').click();
  await expect(page.locator('#posCustomer')).toHaveValue('');
  await page.locator('.pos-card[data-pid="m"]').click();
  await page.locator('#posCheckoutBtn').click();
  expect(await page.evaluate(()=>db.sales.map(s=>[s.payMethod,s.customerId||''])))
    .toEqual([['credit','c1'],['cash','']]);
  expect(errors).toEqual([]);
});

test('add-to-cart keeps working across repeated credit and cash sales with the real confirmation dialogs',async({page})=>{
  const errors=await openShop(page,{realDialogs:true});
  await page.evaluate(()=>{db.settings.waAutoReceipt=true;});
  for(let i=0;i<4;i++){
    await addFabric(page,1);
    await expect.poll(()=>page.evaluate(()=>cart.length)).toBe(1);
    if(i%2){await sellOnCredit(page);}
    else{await page.locator('#posPay').selectOption('cash');await page.locator('#posCheckoutBtn').click();}
    if(await page.locator('#dlgBg.open #dlgNo').isVisible().catch(()=>false))await page.locator('#dlgNo').click();
    await page.waitForTimeout(400);
    if(await page.locator('#dlgBg.open #dlgNo').isVisible().catch(()=>false))await page.locator('#dlgNo').click();
    await page.locator('#modalBg.open .modal-f button:has-text("إغلاق")').click();
  }
  expect(await page.evaluate(()=>db.sales.length)).toBe(4);
  expect(errors).toEqual([]);
});

test('an error while adding to the cart is shown and logged instead of a dead button, and the next tap still works',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{let once=true;
    window.__brokenOnce=()=>{if(once){once=false;throw new Error('broken customer data');}};
    const original=renderCart;window.renderCart=function(){window.__brokenOnce();return original.apply(this,arguments);};});
  await page.locator('.pos-card[data-pid="m"]').click();
  await expect(page.locator('#toast')).toContainText('حصلت مشكلة في الكاشير');
  expect(await page.evaluate(()=>db.errorLog.at(-1).msg)).toContain('broken customer data');
  await page.locator('.pos-card[data-pid="m"]').click();
  await expect.poll(()=>page.evaluate(()=>cart.reduce((sum,line)=>sum+line.qty,0))).toBe(2);
  expect(errors).toEqual([]);
});

test('a stuck customer list or an empty dialog layer is cleared before the next tap',async({page})=>{
  const errors=await openShop(page);
  // the till may redraw its footer right after opening; type again if the first keystrokes landed on the old box
  await expect(async()=>{
    await page.locator('#posCustSearch').fill('ورشة');
    await expect(page.locator('.sns-finder-row').first()).toBeVisible({timeout:800});
  }).toPass({timeout:6000});
  await page.evaluate(()=>{document.getElementById('dlgBg').classList.add('open');document.getElementById('dlg').innerHTML='';
    window._posCheckingOut=true;window._snsCheckoutAt=Date.now()-60000;posTap('m');});
  await expect(page.locator('.sns-finder')).toBeHidden();
  await expect(page.locator('#dlgBg')).not.toHaveClass(/open/);
  expect(await page.evaluate(()=>[cart.length,window._posCheckingOut])).toEqual([1,false]);
  expect(errors).toEqual([]);
});

test('every credit invoice shows the customer, previous balance, remaining, total owed, due date, terms and signatures',async({page})=>{
  const errors=await openShop(page);
  await addFabric(page,10);
  await sellOnCredit(page,{paid:400});
  const doc=page.locator('#modal .sns-credit-doc');
  await expect(doc).toContainText('فاتورة آجل جزئي');
  await expect(doc).toContainText('ورشة الأمل');
  await expect(doc).toContainText('01100000000');
  await expect(doc).toContainText('المنصورة');
  await expect(doc.locator('.sns-credit-row').filter({hasText:'الرصيد السابق'})).toContainText('300');
  await expect(doc.locator('.sns-credit-due')).toContainText('1,000');
  await expect(doc.locator('.sns-credit-total')).toContainText('1,300');
  await expect(doc).toContainText('باقي 30 يوم');
  await expect(doc.locator('.sns-credit-sign')).toContainText('توقيع العميل / المستلم');
  await expect(doc.locator('.sns-credit-terms')).toContainText('أتعهد بسداد المبلغ المتبقي');
  await page.locator('#modalBg.open .modal-f button:has-text("إغلاق")').click();
  // the second credit invoice starts from the new balance
  await addFabric(page,1);
  await sellOnCredit(page);
  await expect(page.locator('#modal .sns-credit-doc .sns-credit-row').filter({hasText:'الرصيد السابق'})).toContainText('1,300');
  await expect(page.locator('#modal .sns-credit-doc .sns-credit-total')).toContainText('1,440');
  await expect(page.locator('#modal .sns-credit-doc')).toContainText('فاتورة آجل');
  const sale=await page.evaluate(()=>{const s=db.sales.at(-1);return {before:s.balanceBefore,after:s.balanceAfter,balance:findCustomer('c1').balance,
    wa:snsCreditWhatsAppLines(s).join('|'),thermal:snsCreditThermalHtml(s)};});
  expect([sale.before,sale.after,sale.balance]).toEqual([1300,1440,1440]);
  expect(sale.wa).toContain('إجمالي المستحق عليك');
  expect(sale.thermal).toContain('توقيع العميل');
  expect(sale.thermal).toContain('1,440');
  expect(errors).toEqual([]);
});

test('cash sales to a customer who owes from before show the old balance (no credit terms), and the shop can write its own credit terms',async({page})=>{
  const errors=await openShop(page);
  await page.locator('.pos-card[data-pid="m"]').click();
  await page.locator('#posCustSearch').fill('ورشة');await page.locator('.sns-finder-row').first().click();
  await page.locator('#posPay').selectOption('cash');
  await page.locator('#posCheckoutBtn').click();
  await expect(page.locator('#modal h3')).toContainText('فاتورة');
  // r183 (التقوى «مجابش انه عليه قديم»): الورشة عليها 300 قديم → الفاتورة النقدي بتطبع رصيدها السابق، من غير شروط الآجل
  const doc=page.locator('#modal .sns-credit-doc');
  await expect(doc).toHaveCount(1);
  await expect(doc.locator('.sns-credit-row').filter({hasText:'الرصيد السابق'})).toContainText('300');
  await expect(doc).toContainText('فاتورة نقدي');
  await expect(page.locator('#modal .sns-credit-terms')).toHaveCount(0);
  await page.evaluate(()=>closeModal());
  await page.evaluate(()=>go('settings'));
  await page.evaluate(()=>{document.getElementById('s_credit_terms').value='السداد خلال 15 يوم من تاريخ الفاتورة.';saveBrand();go('pos');});
  expect(await page.evaluate(()=>db.settings.creditTerms)).toBe('السداد خلال 15 يوم من تاريخ الفاتورة.');
  await addFabric(page,1);
  await sellOnCredit(page);
  await expect(page.locator('#modal .sns-credit-terms')).toHaveText('السداد خلال 15 يوم من تاريخ الفاتورة.');
  expect(errors).toEqual([]);
});

test('an old credit invoice without a saved balance still prints the credit block with today’s customer balance',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{db.sales.push({id:'old',no:7,date:'2026-11-01',customerId:'c1',customerName:'ورشة الأمل',items:[{pid:'m',name:'مخدة',qty:2,price:50,cost:30}],
    sub:100,disc:0,vat:0,vatP:0,total:100,cost:60,profit:40,paidAmount:0,dueAmount:100,dueDate:'2026-12-01',payMethod:'credit',branch:'main'});viewInvoice('sale','old');});
  const doc=page.locator('#modal .sns-credit-doc');
  await expect(doc).toHaveAttribute('data-credit-status','late');
  await expect(doc).toContainText('متأخرة');
  await expect(doc.locator('.sns-credit-live')).toContainText('300');
  await expect(doc.locator('.sns-credit-row').filter({hasText:'الرصيد السابق'})).toHaveCount(0);
  expect(errors).toEqual([]);
});
