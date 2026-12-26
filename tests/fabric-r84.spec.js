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
async function cut(page,pid,cm){
  await page.locator(`.pos-card[data-pid="${pid}"]`).click();
  await page.locator('#up_pick_mode').selectOption('fabric_cm');
  await page.locator('#up_pick_amount').fill(String(cm));
  await page.locator('#up_pick_add').click();
}

test('selling one cut from the home warehouse goes back to the shop for the next customer',async({page})=>{
  const errors=await openShop(page);
  await page.locator('.pos-card[data-pid="h"]').click();
  await page.getByRole('button',{name:/بيع من المخزن ده/}).click();
  await page.locator('#up_pick_mode').selectOption('fabric_cm');await page.locator('#up_pick_amount').fill('200');await page.locator('#up_pick_add').click();
  expect(await page.evaluate(()=>fatCurBranch())).toBe('home');
  await page.locator('#posCheckoutBtn').click();
  await expect.poll(()=>page.evaluate(()=>fatCurBranch())).toBe('main');
  expect(await page.evaluate(()=>[db.sales.at(-1).branch,findProduct('h').bq])).toEqual(['home',{main:0,home:18}]);
  await page.evaluate(()=>closeModal());
  await cut(page,'k',100);await page.locator('#posCheckoutBtn').click();
  expect(await page.evaluate(()=>[db.sales.at(-1).branch,findProduct('k').bq])).toEqual(['main',{main:9,home:30}]);
  expect(errors).toEqual([]);
});

test('after a credit sale to a workshop the next bill starts as a cash customer',async({page})=>{
  const errors=await openShop(page);
  await cut(page,'k',100);
  await page.locator('#posCustomer').selectOption('c1');
  await page.locator('#posPay').selectOption('credit');
  await page.locator('#posCheckoutBtn').click();
  await expect.poll(()=>page.evaluate(()=>document.getElementById('posCustomer').value)).toBe('');
  await page.evaluate(()=>closeModal());
  await cut(page,'k',100);await page.locator('#posCheckoutBtn').click();
  expect(await page.evaluate(()=>[db.sales.map(s=>s.customerId||''),db.customers[0].balance])).toEqual([['c1',''],140]);
  expect(errors).toEqual([]);
});

test('a centimetre cut shows metres and the price per metre on the invoice',async({page})=>{
  const errors=await openShop(page);
  await cut(page,'k',300);await page.locator('#posCheckoutBtn').click();
  const row=page.locator('#modal tbody tr').first();
  await expect(row).toContainText('3 متر');
  await expect(row.locator('td').nth(2)).toContainText('140.00');
  await expect(row).not.toContainText('1.40');
  await expect(row.locator('td').nth(3)).toContainText('420.00');
  expect(errors).toEqual([]);
});

test('paying a supplier from a wallet with too little balance asks first and can be cancelled',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{db.suppliers[0].balance=1000;window.asked='';confirmBox=async message=>{asked=message;return false;};promptBox=async()=>600;fatAskAccount=async()=>'vf';});
  await page.evaluate(()=>snsSettleParty('purchase','s1'));
  expect(await page.evaluate(()=>[asked.includes('فودافون كاش'),db.suppliers[0].balance,bankBalance('vf'),db.cash.length])).toEqual([true,1000,0,0]);
  await page.evaluate(async()=>{db.cash.push({id:'dep',type:'in',amount:800,desc:'إيداع',date:today(),acct:'vf',bankId:'vf'});asked='';await snsSettleParty('purchase','s1');});
  expect(await page.evaluate(()=>[asked,db.suppliers[0].balance])).toEqual(['',400]);
  expect(errors).toEqual([]);
});

test('the owner returns a home-warehouse purchase from the shop without switching warehouses by hand',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{go('purchases');invoiceForm('purchase',null,'s1');invLines=[{pid:'k',qty:20,price:80}];renderInvLines();calcInv();});
  await page.locator('#snsPurchaseWarehouse').selectOption('home');
  await page.locator('#inv_pm').selectOption('credit');
  await page.evaluate(()=>saveInvoice());
  await page.locator('#modal .modal-f').getByRole('button',{name:'مرتجع',exact:true}).click();
  await expect(page.locator('#modal')).toContainText('مرتجع');
  expect(await page.evaluate(()=>activeBranch())).toBe('home');
  await page.locator('#modal .inv-items input').first().fill('5');
  await page.locator('#modal .modal-f').getByRole('button',{name:/تأكيد/}).click();
  expect(await page.evaluate(()=>[findProduct('k').bq,db.suppliers[0].balance,db.returns.length])).toEqual([{main:10,home:45},1200,1]);
  await page.evaluate(()=>closeModal());
  await expect.poll(()=>page.evaluate(()=>activeBranch())).toBe('main');
  expect(await page.evaluate(()=>fatTrialBalance('','').balanced)).toBe(true);
  expect(errors).toEqual([]);
});

test('on a phone the floating search and size buttons never cover the cart or a dialog',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  const errors=await openShop(page);
  await expect(page.locator('#fatCmdFab')).toBeHidden();
  await page.evaluate(()=>go('products'));
  // r85: على الموبايل مابقوش يظهروا خالص؛ حجم الخط بقى في القائمة الجانبية
  await expect(page.locator('#fatCmdFab')).toBeHidden();
  await expect(page.locator('#snsSidebar .sns-zoom-btn')).toHaveCount(1);
  await page.evaluate(()=>snsBulkStock());
  await expect(page.locator('#fatCmdFab')).toBeHidden();
  await expect(page.locator('#fatDispFab')).toBeHidden();
  expect(errors).toEqual([]);
});
