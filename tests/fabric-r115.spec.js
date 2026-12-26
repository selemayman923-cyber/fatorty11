const { test, expect } = require('@playwright/test');
test.use({ serviceWorkers: 'block', timezoneId: 'Africa/Cairo' });

// r115 — بلاغ صاحب المحل بالصورة: الكمية والسعر بكسور لأي صنف (1.5 لوح فوم كانت «اكتب الكمية» وإجمالي صفر)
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










const items=()=>{
  db.products=[
   {id:'fp',name:'فوم روز / أسود 8 ملي | 120×200 سم | كثافة 18',cat:'إسفنج',unit:'لوح',qty:10,bq:{main:6,home:4},cost:45,price:70},
   {id:'gl',name:'غرا تنجيد',cat:'إكسسوارات',unit:'قطعة',qty:40,bq:{main:40,home:0},cost:45,price:70},
   {id:'pl',name:'مخدة فايبر',cat:'مخدات',unit:'قطعة',qty:20,bq:{main:20,home:0},cost:50,price:90,upholstery:{kind:'pillow',priceBasis:'unit'}},
   {id:'bx',name:'دبابيس',cat:'إكسسوارات',unit:'علبة',qty:20,bq:{main:20,home:0},cost:5,price:9,boxStock:true,packSize:10}];
  _rebuildProdIdx();go('pos');};

test('the photo: 1.5 sheets of a foam item add to the cart at 70 × 1.5 = 105 and the stock drops by 1.5',async({page})=>{
  const errors=await openShop(page);await page.evaluate(items);
  await page.evaluate(()=>openItemPicker('fp'));
  const qty=page.locator('#pickQty');await qty.fill('1.5');await qty.dispatchEvent('input');
  await expect(page.locator('#pickInfo')).toContainText('105.00');
  await expect(page.locator('#snsPickerConfirm')).toBeEnabled();
  await page.screenshot({path:'test-results/r115-picker-1.5.png'});
  await page.locator('#snsPickerConfirm').click();
  await expect.poll(()=>page.evaluate(()=>cart.map(c=>[c.pid,c.qty]))).toEqual([['fp',1.5]]);
  await page.evaluate(()=>posCheckout());
  await expect.poll(()=>page.evaluate(()=>db.sales.length)).toBe(1);
  expect(await page.evaluate(()=>({total:db.sales[0].total,qty:findProduct('fp').qty,main:findProduct('fp').bq.main}))).toEqual({total:105,qty:8.5,main:4.5});
  expect(errors).toEqual([]);
});

test('a plain piece item takes fractions too, in the picker and when typing the cart quantity',async({page})=>{
  const errors=await openShop(page);await page.evaluate(items);
  await page.evaluate(()=>openItemPicker('gl'));
  await page.locator('#pickQty').fill('2.25');await page.locator('#pickQty').dispatchEvent('input');
  await expect(page.locator('#pickInfo')).toContainText('157.50');
  await page.locator('#snsPickerConfirm').click();
  await page.evaluate(()=>{window.promptBox=async()=>'٢٫٥';});
  await page.evaluate(()=>snsCartQtyEdit(cart[0].lid));
  await expect.poll(()=>page.evaluate(()=>cart[0].qty)).toBe(2.5);
  expect(errors).toEqual([]);
});

test('a price with piasters works: custom price 70.25 × 1.5 = 105.38',async({page})=>{
  const errors=await openShop(page);await page.evaluate(items);
  await page.evaluate(()=>openItemPicker('fp'));
  await page.locator('#pickQty').fill('1.5');await page.locator('#pickQty').dispatchEvent('input');
  const price=page.locator('#pickCustomPrice');await price.fill('70.25');await price.dispatchEvent('input');
  await expect(page.locator('#pickInfo')).toContainText('105.38');
  await expect(page.locator('#snsPickerConfirm')).toBeEnabled();
  expect(errors).toEqual([]);
});

test('boxes in a carton and the specialised upholstery items keep their own rules',async({page})=>{
  const errors=await openShop(page);await page.evaluate(items);
  expect(await page.evaluate(()=>[snsAllowsFraction(findProduct('bx')),snsAllowsFraction(findProduct('pl')),snsAllowsFraction(findProduct('fp')),snsAllowsFraction(findProduct('gl'))])).toEqual([false,false,true,true]);
  expect(errors).toEqual([]);
});

test('buying 2.5 sheets split between the two warehouses saves with fractions',async({page})=>{
  const errors=await openShop(page);await page.evaluate(items);
  const res=await page.evaluate(async()=>{db.suppliers=[{id:'s1',name:'مصنع',phone:'012',balance:0}];go('purchases');invoiceForm('purchase',null,'s1');
    invLines=[{pid:'fp',qty:2.5,price:45,receiptAllocation:{pid:'fp',quantities:{main:'1.5',home:'1'}}}];renderInvLines();calcInv();
    const pm=document.getElementById('inv_pm');pm.value='cash';pm.dispatchEvent(new Event('change'));await saveInvoice();await new Promise(r=>setTimeout(r,50));try{closeModal();}catch(_){}
    return {purchases:db.purchases.length,bq:findProduct('fp').bq,qty:findProduct('fp').qty,whole:snsWholePurchasedStock(findProduct('fp'))};});
  expect([res.purchases,res.qty,res.bq]).toEqual([1,12.5,{main:7.5,home:5}]);
  expect(res.whole).toBe(false);
  expect(errors).toEqual([]);
});

test('other activities keep the r88 rule: a piece item is whole unless marked «يتباع بكسور»',async({page})=>{
  const errors=await openShop(page);
  const r=await page.evaluate(()=>{snsSetActivity('supermarket');const plain={id:'n',name:'مسامير',unit:'قطعة',qty:5,price:10};const marked={...plain,id:'m',allowFraction:true};
    const out=[snsAllowsFraction(plain),snsAllowsFraction(marked)];snsSetActivity('upholstery');out.push(snsAllowsFraction(plain));return out;});
  expect(r).toEqual([false,true,true]);
  expect(errors).toEqual([]);
});
