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

test('a purchase of curtains can be entered as cartons; pieces, piece price and cost stay right',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{go('purchases');invoiceForm('purchase',null,'s1');setLineProduct(0,'cur');invLines[0].price=20;renderInvLines();calcInv();});
  const row=page.locator('#invBody tr').first();
  const cartons=row.locator('.sns-inv-cartons input');
  await cartons.fill('10');
  await expect(row.locator('td').nth(1).locator('input[type=number]').first()).toHaveValue('500');
  await expect(row.locator('.sns-inv-carton-hint')).toHaveText('= 10 كرتونة');
  expect(await page.evaluate(()=>[invLines[0].qty,invLines[0].price])).toEqual([500,20]);
  await row.locator('td').nth(1).locator('input[type=number]').first().fill('105');
  await expect(row.locator('.sns-inv-carton-hint')).toHaveText('= 2 كرتونة + 5 قطعة');
  await expect(cartons).toHaveValue('');
  await cartons.fill('4');
  await page.locator('#inv_pm').selectOption('credit');
  await page.evaluate(()=>saveInvoice());
  expect(await page.evaluate(()=>[db.purchases[0].items[0].qty,db.purchases[0].total,findProduct('cur').qty,findProduct('cur').cost])).toEqual([200,4000,700,20]);
  expect(errors).toEqual([]);
});

test('the sales invoice shows the carton breakdown too',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{go('sales');invoiceForm('sale');setLineProduct(0,'cur');});
  const row=page.locator('#invBody tr').first();
  await row.locator('.sns-inv-cartons input').fill('3');
  await expect(row.locator('.sns-inv-carton-hint')).toHaveText('= 3 كرتونة');
  expect(await page.evaluate(()=>[invLines[0].qty,invLines[0].price])).toEqual([150,62]);
  expect(errors).toEqual([]);
});

test('on a phone the «sold» message no longer sits on the invoice buttons',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  const errors=await openShop(page);
  await page.evaluate(()=>posTap('m'));
  await page.locator('#posCheckoutBtn').click();
  await expect(page.locator('#toast')).toHaveClass(/show/);
  await page.waitForTimeout(400);
  const toast=await page.locator('#toast').boundingBox();
  const footer=await page.locator('#modal .modal-f').boundingBox();
  expect(toast.y+toast.height).toBeLessThan(footer.y);
  expect(toast.y).toBeGreaterThan(40);
  await page.setViewportSize({width:1280,height:800});
  expect(errors).toEqual([]);
});
