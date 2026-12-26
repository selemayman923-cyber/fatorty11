const { test, expect } = require('@playwright/test');
test.use({ serviceWorkers: 'block', timezoneId: 'Africa/Cairo' });

// r118 — قرارات صاحب المحل (أ مرتجع حر · ب مرتجع مورد حر · ج استبدال · د كشوف كل الورش) + خريطة #23 (تكملة الجرد بعد إعادة الفتح)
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
      {id:'half',name:'نص لوح فوم 18 سم',cat:'إسفنج',unit:'لوح',qty:4,bq:{main:0,home:4},price:800,cost:500},
      {id:'r1',name:'قطيفة ملكي',cat:'أقمشة',unit:'متر',qty:60,bq:{main:60},cost:80,price:140,upholstery:{kind:'fabric',roll:'T-7',color:'كحلي'}},
      {id:'st',name:'ستارة 10 سم',cat:'إكسسوارات',unit:'قطعة',qty:300,bq:{main:300},cost:200,price:310,packSize:50,variants:['أبيض','بيج']}];
    db.customers=[{id:'w1',name:'ورشة الأمل',phone:'01100000000',balance:0},{id:'w2',name:'ورشة النور',phone:'01200000000',balance:0}];_rebuildCustIdx();
    window.confirmBox=async()=>true;window.__wa=[];window.waSendMsg=(phone,msg)=>window.__wa.push(msg);db.settings.ownerPhone='01000000001';window.__printed=[];
    window.open=()=>{const doc={html:'',open(){},write(h){this.html+=h;},close(){window.__printed.push(this.html);}};return {document:doc,focus(){},print(){},close(){},closed:false};};
    _rebuildProdIdx();applyBrand();applyLang();go('pos');});
  return errors;
}












const shots=async(page,name,locator)=>{
  for(const [w,theme] of [[390,'light'],[390,'dark'],[1280,'light'],[1280,'dark']]){
    await page.setViewportSize({width:w,height:w===390?844:900});
    await page.evaluate(t=>document.body.classList.toggle('dark',t==='dark'),theme);await page.waitForTimeout(120);
    await (locator||page).screenshot({path:`review-evidence/r118-${name}-${w}-${theme}.png`});
  }
  await page.evaluate(()=>document.body.classList.remove('dark'));await page.setViewportSize({width:390,height:844});
};
// كلمات إنجليزي ظاهرة لصاحب المحل (بنستثني الأرقام والرموز)
const english=async locator=>(await locator.innerText()).match(/[A-Za-z]{2,}/g)||[];

test('a: the owner records a return without an invoice from the returns screen (reason required, stock back, «من غير فاتورة» in the log)',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  const errors=await openShop(page);
  await page.evaluate(()=>{addCash('in',5000,'رصيد الدرج','t');go('returns');});
  await expect(page.locator('#topActions')).toContainText('مرتجع من غير فاتورة');
  await page.locator('#topActions button',{hasText:'مرتجع من غير فاتورة'}).first().click();
  const form=page.locator('[data-free-return="sale"]');await expect(form).toBeVisible();
  await page.locator('#fr_q').fill('نص لوح');await page.locator('.sns-free-ret-hit').first().click();
  await page.locator('.sns-free-ret-lines input').first().fill('1.5');
  await page.locator('#fr_wh').selectOption('home');
  await shots(page,'free-return-form',page.locator('#modal'));
  expect(await english(page.locator('#modal'))).toEqual([]);
  await page.locator('#fr_save').click();
  await expect(page.locator('#toast')).toContainText('سبب المرتجع');
  await page.locator('#fr_reason').fill('الزبون رجّع ومعاهوش الفاتورة');
  const cash=await page.evaluate(()=>cashBalance());
  await page.locator('#fr_save').click();
  await expect(page.locator('#content')).toContainText('من غير فاتورة');
  const r=await page.evaluate(()=>({half:findProduct('half').bq,qty:findProduct('half').qty,cash:cashBalance(),rec:db.returns.at(-1)}));
  expect([r.qty,r.half]).toEqual([5.5,{main:0,home:5.5}]);
  expect(r.cash).toBe(cash-1200);expect(r.rec.noInvoice).toBe(true);expect(r.rec.reason).toBe('الزبون رجّع ومعاهوش الفاتورة');
  await shots(page,'returns-log',page.locator('#content'));
  expect(errors).toEqual([]);
});

test('a: a cashier asking for a free return gets «للمالك بس» with a next step instead of a form',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  const errors=await openShop(page);
  // الكاشير مابيدخلش شاشة المرتجعات أصلًا (بيرجع للكاشير)، فبنتأكد إن الدالة نفسها بتقفل بسبب واضح
  await page.evaluate(()=>{db.settings.role='cashier';CURRENT_ROLE='cashier';snsFreeReturnForm('sale');});
  await expect(page.locator('#toast')).toContainText('للمالك بس');await expect(page.locator('#toast')).toContainText('اعمل المرتجع من الفاتورة');
  await expect(page.locator('[data-free-return]')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('c: exchange — the return is recorded, the till shows only the difference, the banner clears after the sale',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  const errors=await openShop(page);
  await page.evaluate(()=>{db.products.push({id:'bt',name:'زراير تنجيد',unit:'علبة',qty:15,bq:{main:15},cost:70,price:110},{id:'gl',name:'غرا تنجيد',unit:'علبة',qty:10,bq:{main:10},cost:45,price:70});_rebuildProdIdx();addCash('in',5000,'رصيد الدرج','t');go('returns');});
  await page.locator('#topActions button',{hasText:'استبدال'}).click();
  await page.locator('#fr_q').fill('غرا');await page.locator('.sns-free-ret-hit').first().click();
  await page.locator('#fr_reason').fill('استبدال لون');
  await page.locator('#fr_save').click();
  await expect(page.locator('#posCustomer')).toBeAttached();
  await page.evaluate(()=>{posTap('bt');renderCart();posUpdateTotals();});
  const hint=page.locator('.sns-exchange-hint');
  await expect(hint).toContainText('الزبون يدفع الفرق');await expect(hint).toContainText('40.00');
  await shots(page,'exchange-till',page.locator('#cartFoot'));
  const n=await page.evaluate(()=>db.sales.length);
  await page.evaluate(()=>{const p=document.getElementById('posPay');p.value='cash';p.dispatchEvent(new Event('change',{bubbles:true}));posCheckout();});
  await expect.poll(()=>page.evaluate(()=>db.sales.length)).toBe(n+1);
  expect(await page.evaluate(()=>!!window._snsExchange)).toBe(false);
  expect(errors).toEqual([]);
});

test('b: the owner sends goods back to a supplier without an invoice; more than the warehouse holds is refused with the amount',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  const errors=await openShop(page);
  await page.evaluate(()=>{db.suppliers=[{id:'s1',name:'مصنع المحلة',phone:'01200000001',balance:3000}];go('returns');});
  await page.locator('#topActions button',{hasText:'مرتجع للمورد'}).click();
  await page.locator('#fr_q').fill('قطيفة');await page.locator('.sns-free-ret-hit').first().click();
  await page.locator('.sns-free-ret-lines input').first().fill('70');
  await page.locator('#fr_reason').fill('توب معيب');
  await page.locator('#fr_save').click();
  await expect(page.locator('#toast')).toContainText('المخزن فيه 60');
  await page.locator('.sns-free-ret-lines input').first().fill('12.5');
  await shots(page,'supplier-return-form',page.locator('#modal'));
  expect(await english(page.locator('#modal'))).toEqual([]);
  await page.locator('#fr_save').click();
  await expect(page.locator('#content')).toContainText('من غير فاتورة');
  const r=await page.evaluate(()=>({q:findProduct('r1').qty,bq:findProduct('r1').bq,s:findSupplier('s1').balance}));
  expect(r).toEqual({q:47.5,bq:{main:47.5},s:2000});
  expect(errors).toEqual([]);
});

test('d: one screen lists every workshop that owes, WhatsApp next to each, and «طباعة الكل» puts each statement on its own page',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  const errors=await openShop(page);
  await page.evaluate(()=>{const d=today();
    db.customers=[{id:'w1',name:'ورشة الأمل',phone:'01100000000',balance:1800,openingBalance:1800,openingDate:d},
      {id:'w2',name:'ورشة النور',phone:'',balance:650,openingBalance:650,openingDate:d},
      {id:'w3',name:'ورشة السلام',phone:'01000000003',balance:0}];_rebuildCustIdx();go('customers');});
  await page.locator('#topActions button',{hasText:'كشوف الورش'}).click();
  const list=page.locator('.sns-all-st-list tbody tr');
  await expect(list).toHaveCount(2);
  await expect(list.first()).toContainText('ورشة الأمل');await expect(list.first()).toContainText('1,800.00');
  await expect(page.locator('#modal')).toContainText('2,450.00');
  await shots(page,'all-statements',page.locator('#modal'));
  expect(await english(page.locator('#modal .modal-b > .no-print'))).toEqual([]);
  await list.first().locator('[data-wa]').click();
  const wa=await page.evaluate(()=>window.__wa.at(-1));
  expect(wa).toContain('ورشة الأمل');expect(wa).toContain('1,800.00');
  await list.nth(1).locator('[data-wa]').click();
  await expect(page.locator('#toast')).toContainText('مفيش رقم تليفون');
  await page.emulateMedia({media:'print'});
  const sheets=page.locator('.sns-all-st-sheet');
  await expect(sheets).toHaveCount(2);await expect(sheets.first()).toBeVisible();
  expect(await sheets.first().evaluate(e=>getComputedStyle(e).breakAfter)).toBe('page');
  await page.emulateMedia({media:'screen'});
  await expect(sheets.first()).toBeHidden();
  expect(errors).toEqual([]);
});

// خريطة #23: «يعمل جرد لمخزن واحد ويوقفه في النص ويكمّله بكرة»
test('#23: a count draft for one warehouse survives closing and reopening the app, and posting it adjusts only that warehouse',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  const reopen=async()=>{const errors=await openShop(page);
    await page.evaluate(()=>{CURRENT_UID='owner-1';CURRENT_ORG='shop-1';db.settings.activeBranch='home';go('products');});return errors;};
  let errors=await reopen();
  await page.evaluate(()=>stockCountForm());
  await page.locator('#cnt_half').fill('3.5');
  await page.locator('#modal button',{hasText:'حفظ مسودة على الجهاز'}).click();
  await expect(page.locator('#toast')).toContainText('اتحفظت مسودة الجرد');
  await page.reload();
  errors=await reopen();
  await page.evaluate(()=>stockCountForm());
  await expect(page.locator('#cnt_half')).toHaveValue('3.5');
  await page.locator('#modal button',{hasText:'مراجعة فروق الجرد'}).click();
  await page.locator('#snsPostCountReview').click();
  await expect.poll(()=>page.evaluate(()=>findProduct('half').bq)).toEqual({main:0,home:3.5});
  expect(await page.evaluate(()=>localStorage.getItem(snsCountDraftKey('home')))).toBeNull();
  expect(errors).toEqual([]);
});

// r118: «مرتجعات نقدي» في تقفيل اليوم كانت بتحسب أي مرتجع كأنه فلوس طلعت من الدرج — حتى اللي اتخصم من حساب الورشة
test('day close counts only the cash that left the drawer for returns (a return taken off a workshop account is not cash)',async({page})=>{
  const errors=await openShop(page);
  const r=await page.evaluate(async()=>{addCash('in',5000,'رصيد الدرج','t');findCustomer('w1').balance=900;
    const free=async(mode,party,qty)=>{snsFreeReturnForm('sale');snsFreeRetAdd('half');snsFreeRet.lines[0].qty=qty;
      const set=(id,v)=>{const e=document.getElementById(id);e.value=v;e.dispatchEvent(new Event('change',{bubbles:true}));};
      if(party)set('fr_party',party);set('fr_mode',mode);document.getElementById('fr_reason').value='اختبار التقفيل';await snsSaveFreeReturn();};
    await free('credit','w1',1);await free('refund','',0.5);
    return {refund:computeShift(today()).cashRefund,w1:findCustomer('w1').balance};});
  expect(r).toEqual({refund:400,w1:100});
  expect(errors).toEqual([]);
});
