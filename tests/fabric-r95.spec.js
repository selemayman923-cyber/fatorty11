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

async function pick(page,{variant=1,cartons='2',qty='5',discType='pct',disc='10'}={}){
  await page.locator('.pos-card[data-pid="cur"]').click();
  await page.locator('#pickVars button').nth(variant).click();
  await page.locator('#pickCartons').fill(cartons);await page.locator('#pickQty').fill(qty);
  await page.locator('#pickDiscType').selectOption(discType);await page.locator('#pickDisc').fill(disc);
  await page.locator('#snsPickerConfirm').click();
}

test('two cartons and five loose pieces are written that way, and the invoice shows the price before the item discount',async({page})=>{
  const errors=await openShop(page);
  await expect(page.locator('.pos-card[data-pid="cur"]')).toBeVisible();
  await pick(page);
  expect(await page.evaluate(()=>cart.map(line=>[line.label,line.qty,line.price]))).toEqual([['ستارة 10 سم — دهبي · 2 كرتونة + 5 قطعة',105,180]]);
  await page.locator('#posCheckoutBtn').click();
  const first=page.locator('#modal tbody tr').first();
  await expect(first).toContainText('ستارة 10 سم — دهبي · 2 كرتونة + 5 قطعة');
  await expect(first).toContainText('السعر قبل الخصم 200.00 · خصم الصنف 10%');
  await expect(first).toContainText('18,900.00');
  const sale=await page.evaluate(()=>db.sales[0]);
  expect([sale.items[0].itemDisc,sale.items[0].itemDiscType,sale.items[0].grossUnit,sale.total]).toEqual([10,'pct',200,18900]);
  const id=sale.id;
  await page.evaluate(id=>{closeModal();printThermal('sale',id);},id);
  expect(await page.evaluate(()=>window.__printed.at(-1))).toContain('السعر قبل الخصم 200.00');
  expect(errors).toEqual([]);
});

test('changing the quantity in the cart keeps the carton description true',async({page})=>{
  const errors=await openShop(page);
  await pick(page,{disc:'0'});
  const lid=await page.evaluate(()=>cart[0].lid);
  await page.evaluate(lid=>cartQty(lid,1),lid);
  expect(await page.evaluate(()=>[cart[0].label,cart[0].cartons,cart[0].qty])).toEqual(['ستارة 10 سم — دهبي · 2 كرتونة + 6 قطعة',2,106]);
  await page.evaluate(lid=>{for(let i=0;i<7;i++)cartQty(lid,-1);},lid);
  expect(await page.evaluate(()=>[cart[0].label,cart[0].cartons,cart[0].qty])).toEqual(['ستارة 10 سم — دهبي · 1 كرتونة + 49 قطعة',1,99]);
  await page.evaluate(lid=>{window.promptBox=async()=>'100';return snsCartQtyEdit(lid);},lid);
  await expect.poll(()=>page.evaluate(()=>cart[0].label)).toBe('ستارة 10 سم — دهبي · 1 كرتونة + 50 قطعة');
  expect(errors).toEqual([]);
});

test('the item discount label says an amount comes off the whole line',async({page})=>{
  const errors=await openShop(page);
  await page.locator('.pos-card[data-pid="cur"]').click();
  await expect(page.locator('label[for="pickDisc"] .sns-disc-note')).toHaveText('بالجنيه = خصم على السطر كله، مش على القطعة');
  expect(errors).toEqual([]);
});

test('the sales invoice screen can pick the curtain colour and charges its price',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{go('sales');invoiceForm('sale');invLines=[{pid:'cur',qty:3,price:40}];renderInvLines();calcInv();});
  const select=page.locator('.sns-inv-variant select').first();
  await expect(select.locator('option')).toHaveText(['— اختار —','فضي (+22.00)','دهبي (+160.00)','اسود (+117.00)']);
  await select.selectOption('1');
  expect(await page.evaluate(()=>[invLines[0].price,invLines[0].variant,invLines[0].label])).toEqual([200,'دهبي','ستارة 10 سم — دهبي']);
  await page.evaluate(()=>saveInvoice());
  expect(await page.evaluate(()=>[db.sales[0].items[0].name,db.sales[0].items[0].price,db.sales[0].total])).toEqual(['ستارة 10 سم — دهبي',200,600]);
  expect(errors).toEqual([]);
});

test('choosing a curtain on the sales invoice starts at its first colour, like the till',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{go('sales');invoiceForm('sale');setLineProduct(0,'cur');});
  expect(await page.evaluate(()=>[invLines[0].price,invLines[0].variant])).toEqual([62,'فضي']);
  await expect(page.locator('.sns-inv-variant select').first()).toHaveValue('0');
  expect(errors).toEqual([]);
});
