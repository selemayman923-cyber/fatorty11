const { test, expect } = require('@playwright/test');
test.use({ serviceWorkers: 'block', timezoneId: 'Africa/Cairo' });

// r120 — إلغاء إيصال تحصيل / سند صرف من الشاشة (طلب صاحب محل الأقمشة). الخادم والتسويات متختبرين في tools/test-money-void-r120.js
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

const shots=async(page,name,locator)=>{
  for(const [w,theme] of [[390,'light'],[390,'dark'],[1280,'light'],[1280,'dark']]){
    await page.setViewportSize({width:w,height:w===390?844:900});
    await page.evaluate(t=>{document.body.classList.toggle('dark',t==='dark');document.getElementById('toast').className='toast';},theme);await page.waitForTimeout(120);
    await (locator||page).screenshot({path:`review-evidence/r120-${name}-${w}-${theme}.png`});
  }
  await page.evaluate(()=>document.body.classList.remove('dark'));await page.setViewportSize({width:390,height:844});
};
const english=async locator=>(await locator.innerText()).match(/[A-Za-z]{2,}/g)||[];

test('the owner voids a wrong collection from the statement: the money and the balance come back, the receipt is stamped «ملغي», the statement shows both lines',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{const d=today();Object.assign(findCustomer('w1'),{balance:310,openingBalance:310,openingDate:d});
    db.cash.push({id:'open',type:'in',amount:1000,date:d,acct:'cash',note:'رصيد أول'});window.fatAskAccount=async()=>'cash';});
  const before=await page.evaluate(()=>({bal:findCustomer('w1').balance,cash:cashBalance()}));
  expect(before.bal).toBe(310);
  await page.evaluate(()=>snsSettleParty('sale','w1',{preset:{amount:200,account:'cash'}}));
  expect(await page.evaluate(()=>findCustomer('w1').balance)).toBe(110);
  const receipt=await page.evaluate(()=>db.seq.receipt);
  await page.evaluate(()=>statement('customer','w1'));
  await page.getByRole('button',{name:/إلغاء حركة/}).click();
  const center=page.locator('[data-void-center]');
  await expect(center).toContainText('إيصال تحصيل #'+receipt);
  expect(await english(center)).toEqual([]);
  await shots(page,'void-center',page.locator('#modal'));
  // زرار الإلغاء على الموبايل كبير كفاية ومفيش سكرول بالعرض
  const box=await center.locator('.sns-void-btn').first().boundingBox();expect(box.height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
  await page.evaluate(()=>{window.promptBox=async()=>'اتسجل على الورشة الغلط';});
  await center.locator('.sns-void-btn').first().click();
  await expect(page.locator('#toast')).toContainText('اتلغى');
  const after=await page.evaluate(()=>({bal:findCustomer('w1').balance,cash:cashBalance()}));
  expect(after).toEqual(before);
  await expect(page.locator('.sns-st-table')).toContainText('إيصال #'+receipt+' · اتلغى');
  await expect(page.locator('.sns-st-table')).toContainText('إلغاء إيصال #'+receipt+' · ورشة الأمل · اتسجل على الورشة الغلط');
  await shots(page,'statement-after-void',page.locator('#modal'));
  await page.evaluate(no=>snsCollectionReceipt(no),receipt);
  await expect(page.locator('.sns-void-stamp')).toContainText('ملغي');
  await expect(page.getByRole('button',{name:/إلغاء الإيصال/})).toHaveCount(0);
  await shots(page,'receipt-voided',page.locator('#modal'));
  expect(errors).toEqual([]);
});

test('the owner voids a supplier payment voucher from the voucher itself; a cashier sees no void buttons',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{db.suppliers=[{id:'s1',name:'مصنع المحلة',phone:'01200000009',balance:5000}];window.fatAskAccount=async()=>'cash';
    db.cash.push({id:'open',type:'in',amount:10000,date:today(),acct:'cash',note:'رصيد أول'});});
  await page.evaluate(()=>snsSettleParty('purchase','s1',{preset:{amount:1500,account:'cash'}}));
  const voucher=await page.evaluate(()=>db.seq.voucher);
  expect(await page.evaluate(()=>[findSupplier('s1').balance,cashBalance()])).toEqual([3500,8500]);
  await page.evaluate(no=>snsPaymentVoucher(no),voucher);
  await page.evaluate(()=>{window.promptBox=async()=>'الدفعة اتسجلت مرتين';});
  await page.getByRole('button',{name:/إلغاء السند/}).click();
  await expect(page.locator('#toast')).toContainText('اتلغى');
  expect(await page.evaluate(()=>[findSupplier('s1').balance,cashBalance()])).toEqual([5000,10000]);
  await expect(page.locator('.sns-st-table')).toContainText('سند صرف #'+voucher+' · اتلغى');
  // الكاشير
  await page.evaluate(()=>{db.settings.role='cashier';closeModal();statement('supplier','s1');});
  await expect(page.locator('[data-void-open]')).toHaveCount(0);
  await page.evaluate(()=>{closeModal();snsCollectionReceipt(1);});
  await expect(page.getByRole('button',{name:/إلغاء الإيصال/})).toHaveCount(0);
  expect(errors).toEqual([]);
});
