const { test, expect } = require('@playwright/test');
test.use({ serviceWorkers: 'block' });

async function boot(page){
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.route(/^https?:\/\/(?!localhost[:/])/,route=>route.abort());
  await page.addInitScript(()=>{localStorage.setItem('fat_mode','online');localStorage.setItem('fat_nav_nudged','1');});
  await page.route('**/vendor/supabase.min.js',route=>route.fulfill({contentType:'application/javascript',
    body:"window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})}})};"}));
  await page.goto('/index.html');await expect(page.locator('#landing')).toBeVisible();
  return errors;
}

test('fabric receipt and invoice show the price per metre for every measured line',async({page})=>{
  const errors=await boot(page);
  await page.evaluate(()=>{hideLanding();hideAuthScreen();migrate();snsSetActivity('upholstery');
    Object.assign(db.settings,{company:'أقمشة',role:'manager',cashierMustShift:false,termsAccepted:true,_guideShown:true,activeBranch:'main',vat:0,receiptWidth:'58'});
    db.branches=[{id:'main',name:'المحل'}];SUB={plan:'pro',status:'active'};
    db.products=[{id:'a',name:'قطيفة',cat:'أقمشة',qty:20,bq:{main:20},price:140,cost:60,unit:'متر',upholstery:{kind:'fabric',roll:'R1'}}];
    _rebuildProdIdx();go('pos');});
  await page.locator('.pos-card[data-pid="a"]').click();
  await page.locator('#up_pick_mode').selectOption('fabric_cm');
  await page.locator('#up_pick_amount').fill('275');
  await page.locator('#up_pick_discount').fill('10');
  await page.locator('#up_pick_add').click();
  await page.evaluate(()=>posCheckout());
  const receipt=await page.evaluate(()=>{let html='';window.open=()=>({document:{write:h=>{html+=h;},open(){},close(){}},focus(){},print(){},close(){},addEventListener(){}});
    printThermal('sale',db.sales.at(-1).id);return html;});
  expect(receipt).toContain('سعر المتر 140.00');
  expect(receipt).toContain('خصم الصنف 10%');
  expect(receipt).toContain('346.50');
  await page.evaluate(()=>{closeModal();viewInvoice('sale',db.sales.at(-1).id);});
  await expect(page.locator('#modal')).toContainText('سعر المتر 140.00');
  expect(errors).toEqual([]);
});

test('a cashier tied to the shop sees the home warehouse stock and can request a cut from it',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  const errors=await boot(page);
  await page.evaluate(()=>{hideLanding();hideAuthScreen();migrate();snsSetActivity('upholstery');
    CURRENT_UID='cashier-1';CURRENT_ORG='shop-1';CURRENT_ROLE='cashier';V2_READY=true;window._fatMyBranch='main';
    Object.assign(db.settings,{role:'cashier',cashierMustShift:false,termsAccepted:true,_guideShown:true,activeBranch:'main',vat:0});
    db.branches=[{id:'main',name:'المحل'},{id:'home',name:'مخزن البيت'}];SUB={plan:'pro',status:'active'};
    db.products=[{id:'a',name:'قطيفة',cat:'أقمشة',qty:42.5,bq:{main:2.5,home:40},price:140,cost:60,unit:'متر',upholstery:{kind:'fabric',roll:'R1'}}];
    window.calls=[];sb.rpc=async(name,args)=>{calls.push([name,args]);
      return name==='sns_warehouse_availability'?{data:[{branch_id:'home',available:34},{branch_id:'main',available:2.5}],error:null}:{data:[],error:null};};
    _rebuildProdIdx();go('pos');});
  await page.locator('.pos-card[data-pid="a"]').click();
  await page.locator('#up_pick_mode').selectOption('fabric_cm');
  await page.locator('#up_pick_amount').fill('500');
  await expect(page.locator('#up_pick_add')).toBeDisabled();
  const request=page.getByRole('button',{name:'اطلب من المخزن'}).first();
  await expect(request).toBeVisible();
  await expect(request).toHaveAttribute('data-source','home');
  expect(await page.evaluate(()=>calls.some(([name,args])=>name==='sns_warehouse_availability'&&args.p_product==='a'))).toBe(true);
  expect(errors).toEqual([]);
});
