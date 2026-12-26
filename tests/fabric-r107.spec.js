const { test, expect } = require('@playwright/test');
test.use({ serviceWorkers: 'block', timezoneId: 'Africa/Cairo' });

// r107 — العملاء (الورش) على الموبايل كروت فيها الصافي، وعلى الكمبيوتر الجدول مابيتمدّش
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




const seed=()=>{db.customers=[{id:'w1',name:'ورشة الأمل',phone:'01100000000',balance:1200,creditLimit:5000},{id:'w2',name:'ورشة النور للتنجيد الحديث',phone:'01200000000',balance:0},{id:'w3',name:'عم سيد',phone:'',balance:-150}];_rebuildCustIdx();go('customers');};

test('on a phone each workshop is a card with its net balance visible without scrolling',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  const errors=await openShop(page);
  await page.evaluate(seed);
  await expect(page.locator('.sns-cust-table thead')).toBeHidden();
  const r=await page.evaluate(()=>{const t=document.querySelector('.sns-cust-table');const row=[...t.querySelectorAll('tbody tr')].find(x=>x.innerText.includes('ورشة الأمل'));
    const net=row.querySelector('.sns-pb-net').getBoundingClientRect(),box=t.parentElement.getBoundingClientRect();
    return {scroll:t.parentElement.scrollWidth-t.parentElement.clientWidth,netInside:net.left>=box.left-1&&net.right<=box.right+1,net:row.querySelector('.sns-pb-net').innerText,
      due:getComputedStyle(row.querySelector('.sns-pb-due')).display,collect:!!row.querySelector('button[onclick^="collect"]')};});
  expect(r.scroll).toBeLessThanOrEqual(1);
  expect(r.netInside).toBe(true);
  expect(r.net).toContain('1,200.00');
  expect(r.net).toContain('عليه');
  expect(r.due).toBe('none');
  expect(r.collect).toBe(true);
  await page.locator('.sns-cust-table tr',{hasText:'ورشة الأمل'}).getByRole('button',{name:'كشف حساب'}).click();
  await expect(page.locator('#modal')).toContainText('ورشة الأمل');
  expect(errors).toEqual([]);
});

test('on a computer the customer table keeps all columns, fits without sideways scroll and gives the name room',async({page})=>{
  await page.setViewportSize({width:1280,height:800});
  const errors=await openShop(page);
  await page.evaluate(seed);
  await expect(page.locator('.sns-cust-table thead')).toBeVisible();
  const r=await page.evaluate(()=>{const t=document.querySelector('.sns-cust-table');return {cols:t.querySelectorAll('thead th').length,scroll:t.scrollWidth-t.parentElement.clientWidth,name:t.querySelector('tbody td').getBoundingClientRect().width};});
  expect(r.cols).toBeGreaterThanOrEqual(7);
  expect(r.scroll).toBeLessThanOrEqual(1);
  expect(r.name).toBeGreaterThanOrEqual(170);
  expect(errors).toEqual([]);
});
