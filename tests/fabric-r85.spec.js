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
    const P=(id,name,color,roll)=>({id,name,cat:'أقمشة',qty:30,bq:{main:10,home:20},price:140,cost:80,unit:'متر',upholstery:{kind:'fabric',roll,color,widthCm:140}});
    db.products=[P('a','قطيفة','كحلي','T-0001'),P('b','قطيفة','بيج','T-0002'),P('c','شانيليا','بيج','T-0003')];
    window.confirmBox=async()=>true;_rebuildProdIdx();applyBrand();applyLang();go('pos');});
  return errors;
}

test('the stock count, bulk entry and multi-transfer lists tell rolls of the same fabric apart',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{go('products');stockCountForm();});
  await expect(page.locator('#modal tbody tr').nth(0)).toContainText('قطيفة · T-0001 / كحلي');
  await expect(page.locator('#modal tbody tr').nth(1)).toContainText('قطيفة · T-0002 / بيج');
  await page.evaluate(()=>{closeModal();snsBulkStock();});
  await expect(page.locator('#modal [data-bulk="b"]')).toContainText('T-0002 / بيج');
  expect(errors).toEqual([]);
});

test('selling a whole roll does not show the weighing note meant for goods sold by weight',async({page})=>{
  const errors=await openShop(page);
  await page.locator('.pos-card[data-pid="a"]').click();
  await page.locator('#up_pick_mode').selectOption('fabric_roll');
  await expect(page.locator('#up_pick_weight_hint')).toBeHidden();
  await expect(page.locator('#modal')).toContainText('10 متر × 140.00');
  expect(errors).toEqual([]);
});

test('searching "قطيفة بيج" finds the beige velvet roll in the cashier and the items list',async({page})=>{
  const errors=await openShop(page);
  const visible=()=>page.evaluate(()=>[...document.querySelectorAll('#posGrid .pos-card')].filter(card=>card.offsetParent).map(card=>card.dataset.pid));
  await page.locator('#posSearch').fill('قطيفة بيج');
  await expect.poll(visible).toEqual(['b']);
  await page.locator('#posSearch').fill('بيج');
  await expect.poll(async()=>(await visible()).sort()).toEqual(['b','c']);
  await page.evaluate(()=>{go('products');renderProductsTab('قطيفة بيج');});
  await expect(page.locator('#prodTable')).toContainText('T-0002');
  await expect(page.locator('#prodTable')).not.toContainText('T-0001');
  expect(errors).toEqual([]);
});

test('on a phone the text-size control lives in the menu instead of floating over the page',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  const errors=await openShop(page);
  await page.evaluate(()=>go('dashboard'));
  await expect(page.locator('#fatDispFab')).toBeHidden();
  await expect(page.locator('#fatCmdFab')).toBeHidden();
  await page.locator('#snsNavToggle').click();
  const zoom=page.locator('#snsSidebar .sns-zoom-btn');
  await expect(zoom).toBeVisible();
  await zoom.click();
  await expect(page.locator('#fatDispPop')).toBeVisible();
  expect(errors).toEqual([]);
});
