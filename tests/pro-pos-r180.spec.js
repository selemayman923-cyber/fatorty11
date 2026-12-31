const { test, expect } = require('@playwright/test');
test.use({ serviceWorkers: 'block', timezoneId: 'Africa/Cairo' });

// r180 — شاشة الكاشير في الشكل الجديد:
// 1) الكروت بتملا عرض القائمة (3 أعمدة على 1366 بدل عمودين وفراغ)
// 2) القسم المختار باين (كان لونه بيضيع تحت قاعدة قديمة) وبيتنقل لما تختار قسم تاني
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

test('on a 1366 computer the item cards fill the list in at least 3 columns',async({page})=>{
  await page.setViewportSize({width:1366,height:800});
  const errors=await openShop(page);
  // التقوى شغالين بإعداد «سلة عريضة جدًا» — القائمة أضيق، وكان بيظهر فيها عمودين بس
  for(const w of ['normal','xwide']){
    const cols=await page.evaluate(w=>{db.settings.posCartW=w;fatApplyCartWidth();return getComputedStyle(document.getElementById('posGrid')).gridTemplateColumns.split(' ').length;},w);
    expect(cols,w).toBeGreaterThanOrEqual(3);
  }
  expect(errors).toEqual([]);
});

test('the chosen category is marked and looks different, and the mark moves with the choice',async({page})=>{
  await page.setViewportSize({width:1366,height:800});
  const errors=await openShop(page);
  const state=()=>page.evaluate(()=>[...document.querySelectorAll('#posCatBar button')].map(b=>({cat:b.dataset.cat,on:b.getAttribute('aria-pressed'),bg:getComputedStyle(b).backgroundColor})));
  let s=await state();
  expect(s.filter(b=>b.on==='true').length).toBe(1);
  const on=s.find(b=>b.on==='true'),off=s.find(b=>b.on!=='true');
  expect(on.bg).not.toBe(off.bg);
  await page.locator('#posCatBar button[aria-pressed="false"]').first().click();
  const s2=await state();
  expect(s2.filter(b=>b.on==='true').length).toBe(1);
  expect(s2.find(b=>b.on==='true').cat).toBe(off.cat);
  expect(errors).toEqual([]);
});
