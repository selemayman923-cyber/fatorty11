const { test, expect } = require('@playwright/test');
test.use({ serviceWorkers: 'block', timezoneId: 'Africa/Cairo' });

// r106 — أسماء قنوات البيع في الفاتورة لمحل الأقمشة، واسم المرتجع الجزئي من سطر مقاس
async function openShop(page){
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.route(/^https?:\/\/(?!localhost[:/])/,route=>route.abort());
  await page.addInitScript(()=>{localStorage.setItem('fat_mode','online');localStorage.setItem('fat_nav_nudged','1');});
  await page.route('**/vendor/supabase.min.js',route=>route.fulfill({contentType:'application/javascript',
    body:"window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})}})};"}));
  await page.goto('/index.html');await expect(page.locator('#landing')).toBeVisible();
  await page.evaluate(()=>{hideLanding();hideAuthScreen();migrate();snsSetActivity('upholstery');
    Object.assign(db.settings,{company:'أقمشة النور',role:'manager',cashierMustShift:false,termsAccepted:true,_guideShown:true,activeBranch:'main',vat:0});
    db.branches=[{id:'main',name:'الفرع الرئيسي'},{id:'home',name:'مخزن البيت'}];SUB={plan:'pro',status:'active'};
    db.products=[{id:'rb',name:'فوم ريبوند ك70',cat:'إسفنج',qty:3,bq:{main:3},price:5000,cost:3000,upholstery:{kind:'foam',density:70}},
      {id:'half',name:'نص لوح فوم 18 سم',cat:'إسفنج',unit:'لوح',qty:4,bq:{main:0,home:4},price:800,cost:500},
      {id:'r1',name:'قطيفة ملكي',cat:'أقمشة',unit:'متر',qty:60,bq:{main:60},cost:80,price:140,upholstery:{kind:'fabric',roll:'T-7',color:'كحلي'}},
      {id:'st',name:'ستارة 10 سم',cat:'إكسسوارات',unit:'قطعة',qty:300,bq:{main:300},cost:200,price:310,packSize:50,variants:['أبيض','بيج']}];
    db.customers=[{id:'w1',name:'ورشة الأمل',phone:'01100000000',balance:0},{id:'w2',name:'ورشة النور',phone:'01200000000',balance:0}];_rebuildCustIdx();
    window.confirmBox=async()=>true;window.__wa=[];window.waSendMsg=(phone,msg)=>window.__wa.push(msg);db.settings.ownerPhone='01000000001';window.__printed=[];
    window.open=()=>{const doc={html:'',open(){},write(h){this.html+=h;},close(){window.__printed.push(this.html);}};return {document:doc,focus(){},print(){},close(){},closed:false};};
    _rebuildProdIdx();applyBrand();applyLang();go('pos');});
  return errors;
}



test('the sales invoice channel list uses the shop names (in-store, pickup, delivery), not the restaurant ones',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>invoiceForm('sale'));
  const options=await page.locator('#inv_channel option').allTextContents();
  expect(options.join(' | ')).toBe('🏪 بالمحل | 🛍️ استلام | 🚚 توصيل');
  await expect(page.locator('#modal')).not.toContainText('صالة');
  expect(errors).toEqual([]);
});

test('a restaurant still sees dine-in, takeaway and delivery in the invoice',async({page})=>{
  const errors=await openShop(page);
  const options=await page.evaluate(()=>{db.settings.businessType='restaurant';invoiceForm('sale');return [...document.querySelectorAll('#inv_channel option')].map(o=>o.textContent);});
  expect(options.join(' | ')).toBe('🍽️ صالة | 🥡 تيك أواي | 🛵 دليفري');
  expect(errors).toEqual([]);
});

test('returning part of a measured fabric line names what came back, not the original 3 m',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{invoiceForm('sale',null,'w1');invLines=[{pid:'r1',qty:1,price:140}];renderInvLines();snsEditInvoiceMeasurement(0);});
  await page.locator('#up_pick_mode').selectOption('m');
  await page.locator('#up_pick_amount').fill('3');
  await page.locator('#up_pick_add').click();
  await page.evaluate(()=>{calcInv();document.getElementById('inv_pm').value='credit';saveInvoice();});
  const r=await page.evaluate(()=>{const s=db.sales.at(-1);closeModal();returnForm('sale',s.id);retLines[0].ret=1;saveReturn();
    const rt=db.returns.at(-1);return {sold:s.items[0].name,ret:rt.items[0].name,qty:rt.items[0].qty,total:rt.total};});
  expect(r.sold).toContain('3 م');
  expect(r.ret).toBe('قطيفة ملكي · T-7 / كحلي — مرتجع 1 متر من 3');
  expect(r).toMatchObject({qty:1,total:140});
  expect(errors).toEqual([]);
});
