const { test, expect } = require('@playwright/test');
test.use({ serviceWorkers: 'block' });

async function openShop(page,viewport={width:390,height:844}){
  await page.setViewportSize(viewport);
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.route(/^https?:\/\/(?!localhost[:/])/,route=>route.abort());
  await page.addInitScript(()=>{localStorage.setItem('fat_mode','online');localStorage.setItem('fat_nav_nudged','1');});
  await page.route('**/vendor/supabase.min.js',route=>route.fulfill({contentType:'application/javascript',
    body:"window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})}})};"}));
  await page.goto('/index.html');await expect(page.locator('#landing')).toBeVisible();
  await page.evaluate(()=>{hideLanding();hideAuthScreen();migrate();snsSetActivity('upholstery');
    Object.assign(db.settings,{company:'أقمشة',role:'manager',cashierMustShift:false,termsAccepted:true,_guideShown:true,activeBranch:'main',vat:0});
    db.branches=[{id:'main',name:'المحل'},{id:'home',name:'مخزن البيت'}];SUB={plan:'pro',status:'active'};
    db.products=[{id:'a',name:'قطيفة',cat:'أقمشة',qty:60,bq:{main:20,home:40},price:100,cost:60,unit:'متر',upholstery:{kind:'fabric',roll:'R1'}}];
    db.customers=[{id:'c1',name:'عميل',phone:'011',balance:0}];window.confirmBox=async()=>true;_rebuildProdIdx();go('pos');});
  return errors;
}
async function sell(page,metres){
  await page.locator('.pos-card[data-pid="a"]').click();
  await page.locator('#up_pick_mode').selectOption('fabric_cm');
  await page.locator('#up_pick_amount').fill(String(metres*100));
  await page.locator('#up_pick_add').click();
}

test('cart line shows what is left here after the cart and keeps the full warehouse detail one tap away',async({page})=>{
  const errors=await openShop(page);
  await sell(page,2);
  const stock=page.locator('.cart-row .sns-cart-stock').first();
  await expect(stock.locator('summary')).toHaveText('الباقي هنا بعد السلة 18 متر');
  await expect(stock.locator('[data-sns-stock-summary="a"]')).toBeHidden();
  await stock.locator('summary').click();
  await expect(stock.locator('[data-sns-stock-summary="a"]')).toContainText('مخزن البيت 40');
  expect(errors).toEqual([]);
});

test('a fabric shop day close names the in-store channel and counts partial and split cash in the drawer',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{db.banks=[{id:'w',name:'فودافون كاش',accountType:'wallet',opening:0}];shiftOpen();document.getElementById('sh_ofloat').value='200';shiftConfirmOpen();});
  await sell(page,1);await page.evaluate(()=>{posCheckout();closeModal();});
  await sell(page,1);await page.evaluate(()=>{document.getElementById('posCustomer').value='c1';});
  await page.locator('#posPay').selectOption('partial');await page.locator('#posPartialPaid').fill('40');
  await page.evaluate(()=>{posUpdateChange();posCheckout();closeModal();});
  await sell(page,1);await page.locator('#posPay').selectOption('split');await page.locator('#posSplitCash').fill('30');
  await page.evaluate(()=>{posSplitChanged('cash');posCheckout();closeModal();});
  expect(await page.evaluate(()=>fatShiftCashExpected().expected)).toBe(370);
  await page.evaluate(()=>shiftCloseModal());
  await expect(page.locator('#modal')).toContainText('بالمحل');
  await expect(page.locator('#modal')).not.toContainText('صالة');
  expect(errors).toEqual([]);
});

test('bulk stock entry labels every field and numbers each new roll on a phone',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{go('products');snsBulkStock();document.querySelector('#snsBulkNew').insertAdjacentHTML('beforeend',snsBulkStockRow());});
  const rows=page.locator('#modal .sns-bulk-new');
  await expect(rows).toHaveCount(2);
  for(const label of ['اسم القماش','اللون','الأمتار','تكلفة المتر','بيع المتر'])
    await expect(rows.nth(1).getByLabel(label)).toBeVisible();
  expect(await rows.nth(1).evaluate(el=>getComputedStyle(el,'::before').content)).toBe('counter(roll)');
  expect(errors).toEqual([]);
});

test('without a card or wallet account, card money is refused instead of being counted as drawer cash',async({page})=>{
  const errors=await openShop(page,{width:1280,height:800});
  await sell(page,1);
  await page.locator('#posPay').selectOption('split');await page.locator('#posSplitCash').fill('30');
  await page.evaluate(()=>{posSplitChanged('cash');posCheckout();});
  await expect(page.locator('#toast')).toContainText('أضف حساب فيزا أو محفظة');
  await page.locator('#posPay').selectOption('wallet');await page.evaluate(()=>posCheckout());
  expect(await page.evaluate(()=>[db.sales.length,db.cash.length,findProduct('a').bq.main])).toEqual([0,0,20]);
  await page.locator('#posPay').selectOption('cash');await page.evaluate(()=>posCheckout());
  expect(await page.evaluate(()=>[db.sales.length,cashBalance()])).toEqual([1,100]);
  expect(errors).toEqual([]);
});
