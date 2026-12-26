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

test('returning part of a carton line names what actually came back',async({page})=>{
  const errors=await openShop(page);
  await page.locator('.pos-card[data-pid="cur"]').click();
  await page.locator('#pickVars button').nth(1).click();
  await page.locator('#pickCartons').fill('2');await page.locator('#pickQty').fill('5');
  await page.locator('#snsPickerConfirm').click();
  await page.locator('#posCheckoutBtn').click();
  const id=await page.evaluate(()=>db.sales[0].id);
  for(const [qty,name] of [['50','ستارة 10 سم — دهبي · 1 كرتونة'],['7','ستارة 10 سم — دهبي · 7 قطعة'],['48','ستارة 10 سم — دهبي · 48 قطعة']]){
    await page.evaluate(id=>{closeModal();returnForm('sale',id);},id);
    await page.locator('#modal tbody input').first().fill(qty);
    await page.locator('#modalBg.open button:has-text("تأكيد")').click();
    await expect.poll(()=>page.evaluate(()=>db.returns.at(-1)?.items[0].name)).toBe(name);
  }
  expect(await page.evaluate(()=>[db.returns.map(r=>r.items[0].qty),findProduct('cur').qty])).toEqual([[50,7,48],500]);
  expect(errors).toEqual([]);
});

test('on a phone every invoice line is a readable card: item on top, quantity, price and total under it',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  const errors=await openShop(page);
  await page.evaluate(()=>{go('sales');invoiceForm('sale');setLineProduct(0,'cur');});
  const table=page.locator('.inv-items');
  await expect(table.locator('thead')).toBeHidden();
  const row=table.locator('tbody tr').first();
  const [item,qty,price]=await Promise.all([0,1,2].map(n=>row.locator('td').nth(n).boundingBox()));
  expect(item.width).toBeGreaterThan(300);
  expect(qty.y).toBeGreaterThan(item.y+item.height-1);
  expect(Math.abs(qty.y-price.y)).toBeLessThan(2);
  expect(await row.locator('td').nth(1).evaluate(td=>getComputedStyle(td,'::before').content)).toBe('"الكمية"');
  await page.setViewportSize({width:1280,height:800});
  await expect(table.locator('thead')).toBeVisible();
  expect(errors).toEqual([]);
});
