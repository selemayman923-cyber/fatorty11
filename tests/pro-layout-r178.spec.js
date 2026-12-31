const { test, expect } = require('@playwright/test');
test.use({ serviceWorkers: 'block', timezoneId: 'Africa/Cairo' });

// r178.1 — الشكل الجديد على شاشات الكمبيوتر الصغيرة والتابلت:
// 1) عنوان الصفحة ظاهر ومفيش زرار فوقه من 741 لـ 1366 (كان عرضه صفر بين 900 و1279)
// 2) مفيش تمرير أفقي للصفحة
// 3) «إتمام البيع» بعيد عن زرار Aa والبحث بهامش أمان (مش بكسل واحد) — عرض جدول الأصناف بيغطيه fabric-r104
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

test('the page title stays visible and nothing covers it on laptops and tablets',async({page})=>{
  const errors=await openShop(page);
  for(const w of [741,800,900,1024,1100,1280,1366]){
    await page.setViewportSize({width:w,height:800});
    for(const v of ['dashboard','products','customers','pos']){
      const r=await page.evaluate(v=>{go(v);const ttl=document.querySelector('.topbar .ttl').getBoundingClientRect();
        const h=document.querySelector('.topbar .ttl h1, .topbar .ttl h2, .topbar .ttl [id*=itle]')||document.querySelector('.topbar .ttl');const hr=h.getBoundingClientRect();
        const covered=[...document.querySelectorAll('.topbar .acts > *')].filter(e=>{const b=e.getBoundingClientRect();return b.width&&b.height&&!(b.right<=hr.left+1||b.left>=hr.right-1||b.bottom<=hr.top+1||b.top>=hr.bottom-1);}).map(e=>e.id||e.className);
        return {ttl:Math.round(ttl.width),covered,overflow:document.documentElement.scrollWidth-innerWidth,titleLines:Math.round(hr.height)};},v);
      expect.soft(r.ttl,`${v} @${w}`).toBeGreaterThan(80);
      expect.soft(r.covered,`${v} @${w}`).toEqual([]);
      expect.soft(r.overflow,`${v} @${w}`).toBeLessThanOrEqual(0);
    }
  }
  expect(errors).toEqual([]);
});

test('on a 1280 computer the checkout button keeps a safe gap from the floating buttons',async({page})=>{
  await page.setViewportSize({width:1280,height:800});
  const errors=await openShop(page);
  await page.evaluate(fill);
  for(const re of ['غرا','سوستة','مسامير'])await tap(page,re);
  await page.waitForTimeout(400);
  const pos=await page.evaluate(()=>{const r=id=>document.getElementById(id).getBoundingClientRect();const btn=r('posCheckoutBtn'),grand=r('posGrandRow'),cart=r('snsPosCart');
    const fabs=['fatDispFab','fatCmdFab'].map(id=>document.getElementById(id)).filter(e=>e&&e.getBoundingClientRect().width).map(e=>e.getBoundingClientRect());
    // أقل مسافة بين زرار «إتمام البيع» وأي زرار عائم (أفقي أو رأسي)
    const gap=f=>Math.max(f.left-btn.right,btn.left-f.right,f.top-btn.bottom,btn.top-f.bottom);
    return {fabGap:Math.min(...fabs.map(gap)),grandGap:btn.top-grand.bottom,btnInCart:btn.bottom<=cart.bottom+1};});
  expect(pos.fabGap).toBeGreaterThanOrEqual(12);
  expect(pos.grandGap).toBeGreaterThanOrEqual(4);
  expect(pos.btnInCart).toBe(true);
  expect(errors).toEqual([]);
});
