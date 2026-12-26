const { test, expect } = require('@playwright/test');
test.use({ serviceWorkers: 'block' });

async function openShop(page){
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.route(/^https?:\/\/(?!localhost[:/])/,route=>route.abort());
  await page.addInitScript(()=>{localStorage.setItem('fat_mode','online');localStorage.setItem('fat_nav_nudged','1');});
  await page.route('**/vendor/supabase.min.js',route=>route.fulfill({contentType:'application/javascript',
    body:"window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})}})};"}));
  await page.goto('/index.html');await expect(page.locator('#landing')).toBeVisible();
  await page.evaluate(()=>{hideLanding();hideAuthScreen();migrate();snsSetActivity('upholstery');
    Object.assign(db.settings,{company:'أقمشة النور',role:'manager',cashierMustShift:false,termsAccepted:true,_guideShown:true,activeBranch:'main',vat:0});
    db.branches=[{id:'main',name:'المحل'},{id:'home',name:'مخزن البيت'}];SUB={plan:'pro',status:'active'};
    db.banks=[{id:'vf',name:'فودافون كاش',accountType:'wallet',opening:0}];
    db.customers=[{id:'c1',name:'ورشة الأمل',phone:'01100000000',balance:0}];
    db.products=[{id:'cur',name:'ستارة 10 سم',cat:'إكسسوار',price:40,cost:20,unit:'قطعة',qty:500,bq:{main:500},packSize:50,variants:[{name:'فضي',extra:22},{name:'دهبي',extra:160},{name:'اسود',extra:117}]},{id:'m',name:'مخدة',cat:'عام',qty:50,bq:{main:50},price:500,cost:300,unit:'قطعة'},{id:'k',name:'قطيفة',cat:'أقمشة',qty:0,bq:{},price:140,cost:80,unit:'متر',upholstery:{kind:'fabric',roll:'T-7',color:'كحلي'}}];
    db.suppliers=[{id:'s1',name:'مصنع المحلة',phone:'01000000000',balance:0}];
    window.__printed=[];window.open=()=>{const doc={html:'',write(h){this.html+=h;},close(){window.__printed.push(this.html);}};return {document:doc,focus(){},print(){},close(){},closed:false};};
    window.confirmBox=async()=>true;window.__wa=[];window.waSendMsg=(phone,msg)=>window.__wa.push(msg);
    _rebuildProdIdx();_rebuildCustIdx();applyBrand();applyLang();go('pos');});
  return errors;
}

test('the client screenshot: a 1000 discount on a 310 line explains why «أضف للسلة» is grey and offers to remove it',async({page})=>{
  const errors=await openShop(page);
  await page.locator('.pos-card[data-pid="cur"]').click();
  await page.locator('#pickQty').fill('5');
  await page.locator('#pickDisc').fill('1000');
  await page.locator('#pickCustomPrice').fill('62');
  await expect(page.locator('#snsPickerConfirm')).toBeDisabled();
  const hint=page.locator('#snsPickerPriceHint');
  await expect(hint).toHaveClass(/sns-picker-block/);
  await expect(hint).toContainText('الخصم (1,000.00 ج.م) أكبر من أو يساوي قيمة الصنف (310.00 ج.م)');
  await expect(page.locator('#pickDisc')).toHaveAttribute('aria-invalid','true');
  await page.locator('#snsPickerClearDisc').click();
  await expect(page.locator('#pickDisc')).toHaveValue('0');
  await expect(hint).not.toHaveClass(/sns-picker-block/);
  await expect(page.locator('#snsPickerConfirm')).toBeEnabled();
  await page.locator('#snsPickerConfirm').click();
  expect(await page.evaluate(()=>cart.map(line=>[line.pid,line.qty,line.price,line.variant]))).toEqual([['cur',5,62,'فضي']]);
  // the next item opens clean, and a sensible discount still works
  await page.locator('.pos-card[data-pid="cur"]').click();
  await expect(page.locator('#pickDisc')).toHaveValue('0');
  await page.locator('#pickQty').fill('2');await page.locator('#pickDisc').fill('10');
  await expect(page.locator('#snsPickerConfirm')).toBeEnabled();
  await expect(page.locator('#snsPickerPriceHint')).toHaveText('');
  expect(errors).toEqual([]);
});

test('the item picker says what is missing: quantity, percent over 100, or a bad custom price',async({page})=>{
  const errors=await openShop(page);
  await page.locator('.pos-card[data-pid="cur"]').click();
  const hint=page.locator('#snsPickerPriceHint');
  await page.locator('#pickQty').fill('0');
  await expect(hint).toContainText('اكتب الكمية');
  await expect(page.locator('#pickQty')).toHaveAttribute('aria-invalid','true');
  await page.locator('#pickQty').fill('3');
  await page.locator('#pickDiscType').selectOption('pct');
  await page.locator('#pickDisc').fill('150');
  await expect(hint).toContainText('100% أو أقل');
  await page.locator('#pickDisc').fill('10');
  await page.locator('#pickCustomPrice').fill('-5');
  await expect(hint).toContainText('السعر المخصص لازم يكون رقم أكبر من صفر');
  await page.locator('#pickCustomPrice').fill('');
  await expect(page.locator('#snsPickerConfirm')).toBeEnabled();
  expect(await page.locator('#pickDisc').getAttribute('autocomplete')).toBe('off');
  expect(errors).toEqual([]);
});

test('the fabric cut window names the real reason instead of «check measurement, discount and limit»',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{db.products.push({id:'k',name:'قطيفة',cat:'أقمشة',qty:100,bq:{main:100},price:140,cost:80,unit:'متر',upholstery:{kind:'fabric',roll:'T-1',color:'كحلي'}});
    _rebuildProdIdx();db.settings.maxDiscPercent=10;go('pos');});
  await page.evaluate(()=>posTap('k'));
  const info=page.locator('#up_pick_info');
  await expect(info).toContainText('اكتب المقاس أو الكمية');
  await page.locator('#up_pick_amount').fill('3');
  await page.locator('#up_pick_discount').fill('100');
  await expect(info).toContainText('لازم تكون أقل من 100%');
  await expect(page.locator('#up_pick_add')).toBeDisabled();
  await page.evaluate(()=>{db.settings.role='cashier';});
  await page.locator('#up_pick_discount').fill('15');
  await expect(info).toContainText('أقصى خصم مسموح لك 10%');
  await page.locator('#up_pick_discount').fill('5');
  await expect(page.locator('#up_pick_add')).toBeEnabled();
  expect(errors).toEqual([]);
});
