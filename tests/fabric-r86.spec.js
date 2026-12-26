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
    const P=(id,name,color,roll)=>({id,name,cat:'أقمشة',qty:30,min:5,bq:{main:10,home:20},price:140,cost:80,unit:'متر',upholstery:{kind:'fabric',roll,color,widthCm:140}});
    db.products=[P('a','قطيفة','كحلي','T-0001'),P('b','قطيفة','بيج','T-0002'),P('c','شانيليا','بيج','T-0003')];
    window.confirmBox=async()=>true;_rebuildProdIdx();applyBrand();applyLang();go('pos');});
  return errors;
}

async function sellCut(page,pid,cm){
  await page.locator(`.pos-card[data-pid="${pid}"]`).click();
  await page.locator('#up_pick_mode').selectOption('fabric_cm');
  await page.locator('#up_pick_amount').fill(String(cm));
  await page.locator('#up_pick_add').click();
  await page.locator('#posCheckoutBtn').click();
  await page.evaluate(()=>closeModal());
}

test('reports count every cut of the same roll together and keep same-name rolls apart',async({page})=>{
  const errors=await openShop(page);
  await sellCut(page,'a',250);await sellCut(page,'a',300);await sellCut(page,'b',100);
  await page.evaluate(()=>go('reports'));
  const content=page.locator('#content');
  await expect(content).toContainText('قطيفة · T-0001 / كحلي');
  await expect(content).toContainText('قطيفة · T-0002 / بيج');
  await expect(content).not.toContainText('— 250 سم');
  expect(await page.evaluate(()=>{const top=forecastTopItems([0,1,2,3,4,5,6].map(dow=>({dow})));return top.map(row=>[row.name,row.qty]);}))
    .toEqual([['قطيفة · T-0001 / كحلي',5.5],['قطيفة · T-0002 / بيج',1]]);
  expect(errors).toEqual([]);
});

test('dashboard, transfer, waste and label printing name the roll and colour',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{findProduct('b').qty=4;findProduct('b').bq={main:4,home:0};go('dashboard');});
  await expect(page.locator('#content')).toContainText('قطيفة · T-0002 / بيج قرّب يخلص');
  await page.evaluate(()=>{go('products');fatTransferModal();});
  await expect(page.locator('#modal select option',{hasText:'T-0002 / بيج'}).first()).toBeAttached();
  await page.evaluate(()=>{closeModal();wasteForm();});
  await expect(page.locator('#w_prod option',{hasText:'T-0001 / كحلي'})).toHaveCount(1);
  await page.evaluate(()=>closeModal());
  const label=page.waitForEvent('popup');
  await page.evaluate(()=>printBarcode('b'));
  const popup=await label;
  await expect(popup.locator('.nm')).toHaveText('T-0002 / بيج · قطيفة');
  expect(errors).toEqual([]);
});
