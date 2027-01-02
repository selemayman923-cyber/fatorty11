const { test, expect } = require('@playwright/test');
test.use({ serviceWorkers: 'block', timezoneId: 'Africa/Cairo' });

// r103 — قرارات صاحب المحل: سعر الإسفنج = العرض × الطول × الارتفاع × سعر المتر المكعب − الخصم (بالجنيه أو بالنسبة)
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
    db.products=[{id:'rb',name:'فوم ريبوند ك70',cat:'إسفنج',qty:3,bq:{main:3},price:5000,cost:3000,upholstery:{kind:'foam',density:70}},
      {id:'half',name:'نص لوح فوم 18 سم',cat:'إسفنج',unit:'لوح',qty:4,bq:{main:0,home:4},price:800,cost:500}];
    window.confirmBox=async()=>true;window.__printed=[];
    window.open=()=>{const doc={html:'',open(){},write(h){this.html+=h;},close(){window.__printed.push(this.html);}};return {document:doc,focus(){},print(){},close(){},closed:false};};
    _rebuildProdIdx();applyBrand();applyLang();go('pos');});
  return errors;
}
async function measure(page,{width='120',length='200',lengthUnit='cm',height='18'}={}){
  await page.evaluate(()=>posTap('rb'));
  await page.locator('#up_pick_mode').selectOption('size');
  await page.locator('#up_pick_length_unit').selectOption(lengthUnit);
  await page.locator('#up_pick_width').fill(width);
  await page.locator('#up_pick_length').fill(length);
  await page.locator('#up_pick_height').fill(height);
}

test('foam is priced width × length × height × the cubic-metre rate, minus a discount in pounds',async({page})=>{
  const errors=await openShop(page);
  await measure(page);
  const info=page.locator('#up_pick_info');
  await expect(info).toContainText('1.2 × 2 × 0.18 = 0.432');
  await expect(info).toContainText('5,000.00');
  await expect(info).toContainText('2,160.00');
  await page.locator('#up_pick_disc_type').selectOption('amount');
  await page.locator('#up_pick_discount').fill('60');
  await expect(info).toContainText('قيمة الخصم 60.00');
  await expect(info).toContainText('إجمالي الصنف 2,100.00');
  await expect(info).not.toContainText('%');
  await page.locator('#up_pick_add').click();
  await expect(page.locator('#cartItems')).toContainText('2,100.00');
  await page.evaluate(()=>posCheckout());
  const sale=await page.evaluate(()=>{const s=db.sales.at(-1);return {total:s.total,disc:s.items[0].measure.discAmount,
    stock:findProduct('rb').qty,bq:findProduct('rb').bq.main,balanced:fatTrialBalance('','').balanced};});
  expect(sale.total).toBe(2100);
  expect(sale.disc).toBe(60);
  expect(sale.stock).toBeCloseTo(3-0.432,9);
  expect(sale.bq).toBeCloseTo(3-0.432,9);
  expect(sale.balanced).toBe(true);
  const receipt=await page.evaluate(()=>{window.__printed=[];printThermal('sale',db.sales.at(-1).id);return window.__printed.join('');});
  expect(receipt).toContain('خصم الصنف 60.00');
  expect(receipt).not.toContain('2.77');
  expect(errors).toEqual([]);
});

test('the percent discount still works and reopening a line keeps the pound discount',async({page})=>{
  const errors=await openShop(page);
  await measure(page,{length:'2',lengthUnit:'m'});
  await page.locator('#up_pick_discount').fill('10');
  await expect(page.locator('#up_pick_info')).toContainText('إجمالي الصنف 1,944.00');
  await expect(page.locator('#up_pick_info')).toContainText('(10%)');
  await page.locator('#up_pick_disc_type').selectOption('amount');
  await page.locator('#up_pick_discount').fill('35.5');
  await page.locator('#up_pick_add').click();
  const lid=await page.evaluate(()=>cart[0].lid);
  expect(await page.evaluate(()=>r2(lineUnit(cart[0])*cart[0].qty))).toBe(2124.5);
  await page.evaluate(lid=>fatSetLineDiscount(lid),lid);
  await expect(page.locator('#up_pick_disc_type')).toHaveValue('amount');
  await expect(page.locator('#up_pick_discount')).toHaveValue('35.5');
  await expect(page.locator('#up_pick_info')).toContainText('إجمالي الصنف 2,124.50');
  expect(errors).toEqual([]);
});

test('a pound discount as big as the line or above the cashier limit is refused with the reason',async({page})=>{
  const errors=await openShop(page);
  await measure(page);
  await page.locator('#up_pick_disc_type').selectOption('amount');
  await page.locator('#up_pick_discount').fill('2160');
  await expect(page.locator('#up_pick_add')).toBeDisabled();
  await expect(page.locator('#up_pick_info')).toContainText('لازم يكون أقل من سعر الصنف قبل الخصم');
  await page.evaluate(()=>{closeModal();db.settings.role='cashier';db.settings.maxDiscPercent=5;});
  await measure(page);
  await page.locator('#up_pick_disc_type').selectOption('amount');
  await page.locator('#up_pick_discount').fill('200');
  await expect(page.locator('#up_pick_add')).toBeDisabled();
  await expect(page.locator('#up_pick_info')).toContainText('5%');
  await page.locator('#up_pick_discount').fill('100');
  await expect(page.locator('#up_pick_add')).toBeEnabled();
  expect(errors).toEqual([]);
});

test('a half sheet saved as its own item is entered and sold in whole pieces from the home store',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{db.settings.activeBranch='home';go('pos');});
  const card=page.locator('.pos-card[data-pid="half"]');
  await expect(card).toBeVisible();
  await card.click();
  await expect(page.locator('#modal')).toContainText('إعداد سعر المتر المكعب');
  await page.getByRole('button',{name:'بيع بسعر القطعة المسجل'}).click();
  await page.locator('#modal').getByRole('button',{name:/أضف للسلة/}).click();
  expect(await page.evaluate(()=>[findProduct('half').pieceSaleOnly,cart.length,cart[0].qty])).toEqual([true,1,1]);
  await card.click();
  await expect(page.locator('#modal')).not.toContainText('إعداد سعر المتر المكعب');
  expect(await page.evaluate(()=>cart.reduce((a,c)=>a+c.qty,0))).toBe(2);
  await page.locator('#posCheckoutBtn').click();
  const r=await page.evaluate(()=>{const p=findProduct('half'),s=db.sales.at(-1);
    return {qty:p.qty,bq:p.bq,total:s.total,line:s.items.reduce((a,it)=>a+it.qty,0),fraction:snsAllowsFraction(p),balanced:fatTrialBalance('','').balanced};});
  // r115: الصنف العادي في التنجيد بقى يقبل كسور (نص لوح زيادة لو احتاج)
  expect(r).toEqual({qty:2,bq:{main:0,home:2},total:1600,line:2,fraction:true,balanced:true});
  expect(errors).toEqual([]);
});

test('each device prints its own invoice numbers (A-1, A-2) and they show everywhere the number appears',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{go('settings');});
  const box=page.locator('.sns-devnum');
  await box.scrollIntoViewIfNeeded();
  await box.locator('#s_devcode').fill('a1');
  await box.getByRole('button',{name:'حفظ رمز الجهاز'}).click();
  await expect(page.locator('#toast')).toContainText('حروف إنجليزي');
  await page.locator('.sns-devnum #s_devcode').fill('a');
  await page.locator('.sns-devnum').getByRole('button',{name:'حفظ رمز الجهاز'}).click();
  await expect(page.locator('#toast')).toContainText('A');
  await page.locator('#s_devnum_on').check();
  await page.evaluate(()=>saveSettings());
  expect(await page.evaluate(()=>[db.settings.deviceNumbering,snsDeviceCode(),db.seq.devSale_A])).toEqual([true,'A',0]);

  await page.evaluate(()=>{db.settings.activeBranch='home';go('pos');addToCart('half');posCheckout();closeModal();addToCart('half');posCheckout();closeModal();});
  const r=await page.evaluate(()=>{const [a,b]=db.sales.slice(-2);window.__printed=[];printThermal('sale',b.id);
    return {nums:[a.devNo,b.devNo],shown:invNo(b),seq:db.seq.devSale_A,receipt:window.__printed.join('')};});
  expect(r.nums).toEqual(['A-1','A-2']);
  expect(r.shown).toBe('#A-2');
  expect(r.seq).toBe(2);
  expect(r.receipt).toContain('A-2');

  await page.evaluate(()=>{go('sales');});
  await page.locator('#content input[type=search], #content input[placeholder*="رقم الفاتورة"]').first().fill('A-1');
  await expect(page.locator('#content')).toContainText('#A-1');
  await expect(page.locator('#content')).not.toContainText('#A-2');

  const formatted=await page.evaluate(()=>{Object.assign(db.settings,{invNumOn:true,invPrefix:'NR',invYear:true,invPad:3});const s=db.sales.at(-1);return invNo(s);});
  // r183: السنة من تاريخ البرنامج نفسه (كانت 2026 ثابتة ووقعت أول 2027)
  expect(formatted).toBe(`NR-${await page.evaluate(()=>today().slice(0,4))}-A-002`);

  // تصحيح فاتورة مرحّلة: البديلة تاخد رقم جديد من نفس الجهاز، والأصلية تفضل بـA-2 وعليها «ملغية»
  await page.evaluate(async()=>{db.settings.invNumOn=false;await editSale(db.sales.at(-1).id);});
  await page.locator('#snsSaleCorrectionReason').fill('العميل غيّر الكمية');
  await page.evaluate(()=>saveInvoice());
  const corrected=await page.evaluate(()=>{const original=db.sales.find(x=>x.devNo==='A-2');const repl=db.sales.find(x=>x.id===original.replacementSaleId);
    return [!!original.voided,repl?.devNo,db.seq.devSale_A];});
  expect(corrected).toEqual([true,'A-3',3]);
  expect(errors).toEqual([]);
});

test('without a device code, or with the option off, numbering stays the shared #1, #2',async({page})=>{
  const errors=await openShop(page);
  const r=await page.evaluate(()=>{db.settings.activeBranch='home';db.settings.deviceNumbering=true;localStorage.removeItem('sns_device_code');go('pos');addToCart('half');posCheckout();closeModal();
    const a=db.sales.at(-1);localStorage.setItem('sns_device_code','B');db.settings.deviceNumbering=false;addToCart('half');posCheckout();closeModal();const b=db.sales.at(-1);
    go('settings');return [a.devNo||null,invNo(a),b.devNo||null,invNo(b)];});
  expect(r).toEqual([null,'#1',null,'#2']);
  expect(errors).toEqual([]);
});

test('a product card focused with the keyboard right after opening the till keeps the focus, so Enter adds it',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{db.settings.activeBranch='home';go('dashboard');go('pos');document.querySelector('.pos-card[data-pid="half"]').focus();});
  await page.waitForTimeout(250);
  expect(await page.evaluate(()=>document.activeElement?.dataset?.pid)).toBe('half');
  await page.evaluate(()=>go('dashboard'));
  await page.evaluate(()=>go('pos'));
  await page.waitForTimeout(250);
  await expect(page.locator('#posSearch')).toBeFocused();
  expect(errors).toEqual([]);
});
