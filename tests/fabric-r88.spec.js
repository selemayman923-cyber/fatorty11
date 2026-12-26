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
    Object.assign(db.settings,{company:'أقمشة',role:'manager',cashierMustShift:false,termsAccepted:true,_guideShown:true,activeBranch:'main',vat:0});
    db.branches=[{id:'main',name:'المحل'},{id:'home',name:'مخزن البيت'}];SUB={plan:'pro',status:'active'};
    db.banks=[{id:'vf',name:'فودافون كاش',accountType:'wallet',opening:0}];
    db.suppliers=[{id:'s1',name:'مصنع المحلة',balance:0}];db.customers=[{id:'c1',name:'ورشة الأمل',phone:'01100000000',balance:0}];
    db.products=[{id:'k',name:'قطيفة',cat:'أقمشة',qty:40,bq:{main:10,home:30},price:140,cost:80,unit:'متر',upholstery:{kind:'fabric',roll:'T-1'}},
      {id:'h',name:'كتان',cat:'أقمشة',qty:20,bq:{main:0,home:20},price:90,cost:50,unit:'متر',upholstery:{kind:'fabric',roll:'T-2'}}];
    window.confirmBox=async()=>true;_rebuildProdIdx();applyBrand();applyLang();go('pos');});
  return errors;
}

test('the cashier finds a customer by name, by a number typed in Arabic digits or with +20, and Enter picks them',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{db.customers=[{id:'c1',name:'ورشة الأمل',phone:'01100000000',balance:350},{id:'c2',name:'أحمد سمير',phone:'0101 234 5678',balance:0},{id:'c3',name:'أحمد علي',phone:'01223334444',balance:0}];_rebuildCustIdx();go('pos');});
  const search=page.locator('#posCustSearch'),results=page.locator('.sns-finder');
  await search.fill('احمد');
  await expect(results.locator('.sns-finder-row[data-id]')).toHaveCount(2);
  await search.fill('٠١٠١٢٣٤');
  await expect(results.locator('.sns-finder-row[data-id]')).toHaveText([/أحمد سمير/]);
  await search.fill('+20 1100000000');
  await expect(results.locator('.sns-finder-row[data-id]').first()).toContainText('ورشة الأمل');
  await expect(results).toContainText('عليه 350.00');
  await page.keyboard.press('Enter');
  await expect(results).toBeHidden();
  expect(await page.evaluate(()=>document.getElementById('posCustomer').value)).toBe('c1');
  await expect(page.locator('#posMemberCard')).toContainText('ورشة الأمل');
  expect(errors).toEqual([]);
});

test('a customer who is not found can be added from the same search with the typed number filled in',async({page})=>{
  const errors=await openShop(page);
  await page.locator('#posCustSearch').fill('01555555555');
  await page.locator('.sns-finder-add').click();
  await expect(page.locator('#pac_phone')).toHaveValue('01555555555');
  await page.locator('#pac_name').fill('مفروشات النيل');
  await page.locator('#modal .modal-f .btn-primary, #modal .btn-primary').first().click();
  await expect.poll(()=>page.evaluate(()=>{const c=db.customers.find(x=>x.name==='مفروشات النيل');return c&&document.getElementById('posCustomer').value===c.id;})).toBe(true);
  expect(errors).toEqual([]);
});

test('an item sold in fractions takes 8.5 from the quick buttons or typed, prices it, and deducts 8.5 from stock',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{snsSetActivity('retail');db.products=[{id:'w',name:'سلك نحاس',cat:'عام',qty:20,bq:{main:20},price:40,cost:25,unit:'قطعة',allowFraction:true},
    {id:'n',name:'مسامير',cat:'عام',qty:20,bq:{main:20},price:10,cost:5,unit:'قطعة'}];_rebuildProdIdx();go('pos');});
  await page.locator('.pos-card[data-pid="w"]').click();
  await page.locator('#pickQty').fill('8');
  await page.locator('.sns-fraction-chips').getByRole('button',{name:'+½'}).click();
  await expect(page.locator('#pickQty')).toHaveValue('8.5');
  await page.locator('#modal .modal-f .btn-primary').click();
  expect(await page.evaluate(()=>[cart[0].qty,posCalc().total])).toEqual([8.5,340]);
  // الكمية من السلة: كتابة بأرقام عربي وفاصلة عربي
  await page.locator('.sns-qty-edit').first().click();
  await page.locator('#dlgInput').fill('٨٫٢٥');
  await page.locator('#dlg').getByRole('button',{name:'تم'}).click();
  expect(await page.evaluate(()=>[cart[0].qty,posCalc().total])).toEqual([8.25,330]);
  // r115 (قرار صاحب محل الأقمشة): في نشاط التنجيد أي صنف عادي بيقبل كسور من غير «يتباع بكسور» — 2.5 مسامير بقت مقبولة
  // (الأنشطة التانية لسه زي r88: بالعدد إلا لو اتعلّم — اختبار في fabric-r115)
  await page.locator('.pos-card[data-pid="n"]').click();
  await page.locator('.sns-qty-edit').nth(1).click();
  await page.locator('#dlgInput').fill('2.5');
  await page.locator('#dlg').getByRole('button',{name:'تم'}).click();
  expect(await page.evaluate(()=>cart[1].qty)).toBe(2.5);
  await page.locator('#posCheckoutBtn').click();
  expect(await page.evaluate(()=>[findProduct('w').qty,findProduct('w').bq.main,findProduct('n').qty,db.sales.at(-1).total,fatTrialBalance('','').balanced])).toEqual([11.75,11.75,17.5,355,true]);
  expect(errors).toEqual([]);
});

test('a one-warehouse shop sells stock that was never assigned to a warehouse instead of calling it out of stock',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{db.branches=[{id:'main',name:'المحل'}];snsSetActivity('retail');
    db.products=[{id:'e',name:'مخدة',cat:'عام',qty:10,bq:{},price:50,cost:30,unit:'قطعة'},{id:'n',name:'ملاية',cat:'عام',qty:6,bq:{'المحل':6},price:90,cost:60,unit:'قطعة'}];_rebuildProdIdx();go('pos');});
  expect(await page.evaluate(()=>[findProduct('e').bq,findProduct('n').bq])).toEqual([{main:10},{main:6}]);
  await expect(page.locator('.pos-card[data-pid="e"]')).not.toHaveClass(/\bout\b/);
  await page.locator('.pos-card[data-pid="e"]').click();
  await page.locator('#posCheckoutBtn').click();
  expect(await page.evaluate(()=>[findProduct('e').qty,findProduct('e').bq.main])).toEqual([9,9]);
  expect(errors).toEqual([]);
});
