const { test, expect } = require('@playwright/test');
test.use({ serviceWorkers: 'block', timezoneId: 'Africa/Cairo' });

// r110 — الأصناف وأعمار الديون على الموبايل كروت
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






const seed=()=>{
  window.fits=()=>{const t=document.querySelector('#content table');return {scroll:t.scrollWidth-t.parentElement.clientWidth,head:getComputedStyle(t.querySelector('thead')).display};};
  db.products=[{id:'r1',name:'قطيفة ملكي',cat:'أقمشة',sku:'Q-7',unit:'متر',qty:30,bq:{main:10,home:20},cost:80,price:140,min:5,upholstery:{kind:'fabric',roll:'T-7',color:'كحلي'}},
    {id:'fp',name:'فوم ريبوند 18 سم | 120×200 | ك70',cat:'إسفنج',unit:'لوح',qty:3,bq:{main:3,home:0},cost:1100,price:1450,min:5}];
  db.customers=[{id:'w1',name:'ورشة الأمل',phone:'01100000000',balance:2400,creditLimit:2000},{id:'w2',name:'ورشة النور',phone:'01200000000',balance:900}];_rebuildProdIdx();_rebuildCustIdx();
  // r115: التاريخ المحلي زي التطبيق (كان UTC فبين 12 و2 الفجر بتوقيت القاهرة الفاتورة بتتسجل يوم بدري)
  const d0=k=>{const d=new Date(today()+'T12:00:00');d.setDate(d.getDate()-k);return d.toISOString().slice(0,10);};
  db.sales=[{id:'a',no:1,date:d0(10),ts:new Date().toISOString(),customerId:'w1',customerName:'ورشة الأمل',items:[],total:1400,paidAmount:0,dueAmount:1400,payMethod:'credit'},
    {id:'b',no:2,date:d0(75),ts:new Date().toISOString(),customerId:'w1',customerName:'ورشة الأمل',items:[],total:1000,paidAmount:0,dueAmount:1000,payMethod:'credit'},
    {id:'c',no:3,date:d0(40),ts:new Date().toISOString(),customerId:'w2',customerName:'ورشة النور',items:[],total:900,paidAmount:0,dueAmount:900,payMethod:'credit'}];};

test('on a phone each item is a card with price and stock, and edit still opens the item',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  const errors=await openShop(page);
  await page.evaluate(seed);
  const r=await page.evaluate(()=>{go('products');return fits();});
  expect(r).toEqual({scroll:0,head:'none'});
  const card=page.locator('#prodTable tr',{hasText:'فوم ريبوند'});
  await expect(card.locator('.sns-p-price')).toHaveAttribute('data-label','سعر البيع');
  expect(await card.locator('.sns-p-price').evaluate(el=>getComputedStyle(el,'::before').content)).toBe('"سعر البيع"');
  await expect(card.locator('.sns-p-price')).toContainText('1,450.00');
  await expect(card.locator('.sns-p-qty')).toHaveAttribute('data-label','المتاح');
  await expect(card.locator('.sns-p-status')).toContainText('منخفض');
  await expect(card.locator('.sns-p-sku')).toBeHidden();
  await card.getByRole('button',{name:'تعديل'}).click();
  await expect(page.locator('#modal')).toContainText('تعديل صنف');
  await expect(page.locator('#modal').getByLabel('اسم الصنف').first()).toHaveValue(/فوم ريبوند/);
  expect(errors).toEqual([]);
});

test('on a phone the debt ageing shows one card per workshop with its total, buckets and reminder',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  const errors=await openShop(page);
  await page.evaluate(seed);
  const r=await page.evaluate(()=>{go('aging');return fits();});
  expect(r).toEqual({scroll:0,head:'none'});
  const card=page.locator('#content table.sns-aging-cards tr',{hasText:'ورشة الأمل'});
  await expect(card.locator('.sns-g-total')).toContainText('2,400.00');
  await expect(card.locator('.sns-g-b').first()).toHaveAttribute('data-label',/0 - 30/);
  await expect(card.locator('.sns-g-b').first()).toContainText('1,400.00');
  await expect(card.locator('.sns-g-old')).toContainText('75');
  await expect(card.getByRole('button',{name:'تذكير واتساب ورشة الأمل'})).toBeVisible();
  const totalBox=await card.locator('.sns-g-total').boundingBox();
  expect(totalBox.height).toBeLessThan(30);
  await expect(page.locator('#content table.sns-aging-cards tr.sns-g-sum .sns-g-total')).toContainText('3,300.00');
  expect(errors).toEqual([]);
});

test('on a computer items and ageing keep their full tables',async({page})=>{
  await page.setViewportSize({width:1280,height:800});
  const errors=await openShop(page);
  await page.evaluate(seed);
  const r=await page.evaluate(()=>{go('products');const a=getComputedStyle(document.querySelector('#prodTable thead')).display;
    const cols=document.querySelectorAll('#prodTable thead th').length;go('aging');const b=getComputedStyle(document.querySelector('#content table thead')).display;return {a,b,cols};});
  expect(r.a).not.toBe('none');expect(r.b).not.toBe('none');expect(r.cols).toBe(10);
  expect(errors).toEqual([]);
});
