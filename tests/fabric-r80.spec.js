const { test, expect } = require('@playwright/test');
test.use({ serviceWorkers: 'block' });

async function openShop(page,viewport={width:1280,height:800}){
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
    db.products=[{id:'a',name:'قطيفة',cat:'أقمشة',qty:50,bq:{home:50},price:140,cost:80,unit:'متر',upholstery:{kind:'fabric',roll:'R1'}}];
    db.suppliers=[{id:'s1',name:'مورد',phone:'0100',balance:0}];window.confirmBox=async()=>true;_rebuildProdIdx();});
  return errors;
}

test('POS card updates right after a transfer from the home warehouse',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>go('pos'));
  await page.locator('.pos-card[data-pid="a"]').click();
  await page.getByRole('button',{name:/حوّل منه لهنا/}).click();
  await expect(page.locator('#tf_to')).toHaveValue('main');
  await page.locator('#tf_rows input[type=number]').fill('20');
  await page.locator('#snsTransferConfirm').click();
  await expect(page.locator('.pos-card[data-pid="a"]')).not.toHaveClass(/sns-elsewhere/);
  await expect(page.locator('.pos-card[data-pid="a"] .sns-pos-availability')).toContainText('20');
  expect(await page.evaluate(()=>findProduct('a').bq)).toEqual({home:30,main:20});
  expect(errors).toEqual([]);
});

test('supplier statement running balance is positive for money owed to the supplier',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{invoiceForm('purchase',null,'s1');invLines=[{pid:'a',qty:10,price:80}];renderInvLines();calcInv();});
  await page.locator('#inv_pm').selectOption('credit');
  await page.evaluate(()=>{saveInvoice();closeModal();statement('supplier','s1');});
  const row=page.locator('#printArea table').first().locator('tbody tr').first();
  await expect(row.locator('td').last()).toHaveText(/^800\.00/);
  await expect(page.locator('#printArea')).toContainText('الرصيد (مستحق للمورد)');
  await expect(page.locator('#printArea')).toContainText('مستحق للمورد');
  expect(errors).toEqual([]);
});

test('on a phone, dialog table headers stay aligned with their values',async({page})=>{
  const errors=await openShop(page,{width:390,height:844});
  await page.evaluate(()=>{findProduct('a').bq={main:25,home:25};go('products');snsShowOwnerStock(findProduct('a'));});
  const centre=locator=>locator.evaluate(el=>{const r=el.getBoundingClientRect();return Math.round(r.left+r.width/2);});
  const table=page.locator('#modal .sns-wh-table table');
  for(const index of [1,2,3]){
    const head=await centre(table.locator('thead th').nth(index));
    const cell=await centre(table.locator('tbody tr').first().locator('td').nth(index-1));
    expect(Math.abs(head-cell)).toBeLessThan(4);
  }
  const box=await page.locator('#modal .sns-wh-table').boundingBox();
  expect(box.width).toBeLessThanOrEqual(390);
  expect(errors).toEqual([]);
});

test('merging duplicate items keeps every warehouse balance matching the total',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{db.products=[{id:'x1',name:'خيط',cat:'إكسسوارات',qty:6,unit:'قطعة',cost:1,price:2},
    {id:'x2',name:'خيط',cat:'إكسسوارات',qty:4,bq:{home:4},unit:'قطعة',cost:1,price:2}];_rebuildProdIdx();dupMergeModal();});
  await page.evaluate(()=>dupMergeApply());
  await expect.poll(()=>page.evaluate(()=>db.products.length)).toBe(1);
  expect(await page.evaluate(()=>{const p=db.products[0];return [p.qty,fatBQSum(p),p.bq];})).toEqual([10,10,{main:6,home:4}]);
  expect(errors).toEqual([]);
});
