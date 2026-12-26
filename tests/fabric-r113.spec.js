const { test, expect } = require('@playwright/test');
test.use({ serviceWorkers: 'block', timezoneId: 'Africa/Cairo' });

// r113 — ملاحظة العميل: شاشة البيع احترافية ونضيفة، وفحص نشاط الأقمشة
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








const fill=()=>{
  db.products=[
   {id:'r1',name:'قطيفة ملكي',cat:'أقمشة',unit:'متر',qty:60,bq:{main:60,home:0},cost:80,price:140,upholstery:{kind:'fabric',roll:'T-7',color:'كحلي'}},
   {id:'r2',name:'شانيل تركي',cat:'أقمشة',unit:'متر',qty:4,bq:{main:4,home:0},cost:120,price:190,upholstery:{kind:'fabric',roll:'T-12',color:'بيج'}},
   {id:'r3',name:'كتان مصري سادة',cat:'أقمشة',unit:'متر',qty:35,bq:{main:20,home:15},cost:60,price:95,upholstery:{kind:'fabric',roll:'T-3',color:'رمادي'}},
   {id:'f1',name:'فوم ريبوند ك70',cat:'إسفنج',qty:3,bq:{main:3,home:0},price:5000,cost:3000,upholstery:{kind:'foam',density:70}},
   {id:'f2',name:'فوم سوبر ك30',cat:'إسفنج',qty:5,bq:{main:2,home:3},price:3200,cost:2100,upholstery:{kind:'foam',density:30}},
   {id:'half',name:'نص لوح فوم 18 سم',cat:'إسفنج',unit:'لوح',qty:4,bq:{main:0,home:4},price:800,cost:500},
   {id:'st',name:'ستارة 10 سم',cat:'إكسسوارات',unit:'قطعة',qty:300,bq:{main:300,home:0},cost:200,price:310,packSize:50,variants:['أبيض','بيج']},
   {id:'pl',name:'مخدة فايبر',cat:'مخدات',unit:'قطعة',qty:20,bq:{main:20,home:0},cost:50,price:90,upholstery:{kind:'pillow'}},
   {id:'gl',name:'غرا تنجيد 1 كيلو',cat:'إكسسوارات',unit:'قطعة',qty:40,bq:{main:40,home:0},cost:45,price:70},
   {id:'zp',name:'سوستة 60 سم',cat:'إكسسوارات',unit:'قطعة',qty:200,bq:{main:200,home:0},cost:3,price:6},
   {id:'nl',name:'مسامير تنجيد علبة',cat:'إكسسوارات',unit:'قطعة',qty:80,bq:{main:80,home:0},cost:20,price:35}];
  _rebuildProdIdx();go('pos');};
const tap=async(page,re)=>page.evaluate(src=>{const r=new RegExp(src);[...document.querySelectorAll('#posGrid .pos-card')].find(x=>r.test(x.textContent)).click();},re);

test('on a computer the grand total and «إتمام البيع» stay visible at the bottom of the cart',async({page})=>{
  await page.setViewportSize({width:1280,height:800});
  const errors=await openShop(page);
  await page.evaluate(fill);
  for(const re of ['غرا','سوستة','مسامير'])await tap(page,re);
  await page.waitForTimeout(400);
  const box=await page.evaluate(()=>{const cart=document.getElementById('snsPosCart').getBoundingClientRect();
    const r=id=>document.getElementById(id).getBoundingClientRect();const btn=r('posCheckoutBtn'),grand=r('posGrandRow');
    const fab=['fatDispFab','fatCmdFab'].map(id=>document.getElementById(id)).filter(Boolean).map(e=>e.getBoundingClientRect());
    const hit=fab.some(f=>f.width&&!(f.right<=btn.left||f.left>=btn.right||f.bottom<=btn.top||f.top>=btn.bottom));
    return {btnInside:btn.top>=cart.top&&btn.bottom<=cart.bottom+1,grandInside:grand.top>=cart.top&&grand.bottom<=btn.top+1,fabOnButton:hit,
      total:document.getElementById('posFinalTotal').textContent};});
  expect(box).toEqual({btnInside:true,grandInside:true,fabOnButton:false,total:expect.stringContaining('111.00')});
  await page.screenshot({path:'test-results/r113-pos-1280-light.png'});
  // the button really works from there
  await page.locator('#posCheckoutBtn').click();
  await expect.poll(()=>page.evaluate(()=>db.sales.length)).toBe(1);
  expect(errors).toEqual([]);
});

test('the fabric shop sale screen: no tip box, whole stock numbers, calm helper buttons',async({page})=>{
  await page.setViewportSize({width:1280,height:800});
  const errors=await openShop(page);
  await page.evaluate(fill);
  await expect(page.locator('#posGrid .pos-card[data-pid="gl"] .sns-pos-availability')).toHaveText('المتاح في المخزن 40 قطعة');
  await expect(page.locator('#posGrid .pos-card[data-pid="r2"] .sns-pos-availability')).toHaveText('المتاح في المخزن 4 متر');
  await tap(page,'غرا');
  await expect(page.locator('#cartItems .cart-row')).toHaveCount(1);
  await expect(page.locator('#posTip')).toHaveCount(0);
  const tile=page.locator('#cartFoot .pa-btn',{hasText:'حجز / تسليم بعدين'});
  await expect(tile.locator('span')).toHaveText('حجز / تسليم بعدين');
  expect(await tile.evaluate(el=>getComputedStyle(el).backgroundColor)).toBe('rgb(255, 255, 255)');
  expect(errors).toEqual([]);
});

test('other activities keep the tip box',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>snsSetActivity('cafe'));await page.evaluate(fill);
  await page.evaluate(()=>{[...document.querySelectorAll('#posGrid .pos-card')][0]?.click();});
  await page.waitForTimeout(300);
  if(await page.locator('#cartItems .cart-row').count())await expect(page.locator('#posTip')).toHaveCount(1);
  expect(await page.evaluate(()=>document.body.classList.contains('sns-biz-upholstery'))).toBe(false);
  expect(errors).toEqual([]);
});

for(const dark of [false,true])test(`on a phone each cart line shows the item name across the line (${dark?'dark':'light'})`,async({page})=>{
  await page.setViewportSize({width:390,height:844});
  const errors=await openShop(page);
  await page.evaluate(fill);
  if(dark)await page.evaluate(()=>document.body.classList.add('dark'));
  for(const re of ['غرا','سوستة','مسامير'])await tap(page,re);
  await page.waitForTimeout(300);
  const lines=await page.evaluate(()=>[...document.querySelectorAll('#cartItems .cart-row')].map(row=>{const n=row.querySelector('.ci-n');
    return {ratio:n.getBoundingClientRect().width/row.getBoundingClientRect().width,visible:row.getBoundingClientRect().height>0,lines:Math.round(n.getBoundingClientRect().height/parseFloat(getComputedStyle(n).lineHeight))};}));
  expect(lines).toHaveLength(3);
  for(const l of lines){expect(l.ratio).toBeGreaterThan(0.85);expect(l.lines).toBeLessThanOrEqual(1);}
  expect(await page.evaluate(()=>{const c=document.getElementById('cartItems');return c.scrollHeight<=c.clientHeight+1;})).toBe(true);
  await page.locator('#cartItems').scrollIntoViewIfNeeded();
  await page.screenshot({path:`test-results/r113-pos-390-${dark?'dark':'light'}.png`,fullPage:true});
  expect(errors).toEqual([]);
});

test('typing in the item search and leaving the sale screen right away does not throw',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(fill);
  await page.locator('#posSearch').pressSequentially('قط',{delay:10});
  await page.evaluate(()=>go('dashboard'));
  await page.waitForTimeout(400);
  expect(errors).toEqual([]);
});

test('the owner settings page has no developer words or code',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>go('settings'));
  const text=await page.locator('.main').innerText();
  for(const word of ['fatRegisterPlugin','Modules','Plugins','init'])expect(text).not.toContain(word);
  expect(errors).toEqual([]);
});
