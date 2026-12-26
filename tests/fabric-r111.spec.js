const { test, expect } = require('@playwright/test');
test.use({ serviceWorkers: 'block', timezoneId: 'Africa/Cairo' });

// r111 — «اليوم في المحل»، مين اشترى من التوب في حركة المخزون، والمصروفات والخزينة على الموبايل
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
  db.products=[{id:'r1',name:'قطيفة ملكي',cat:'أقمشة',unit:'متر',qty:8,min:10,bq:{main:8,home:0},cost:80,price:140,upholstery:{kind:'fabric',roll:'T-7',color:'كحلي'}},
    {id:'f1',name:'فوم ريبوند ك70',cat:'إسفنج',qty:2,bq:{main:2,home:0},cost:3000,price:5000,upholstery:{kind:'foam',density:70}},
    {id:'pl',name:'مخدة',cat:'مخدات',unit:'قطعة',qty:20,bq:{main:20,home:0},cost:50,price:90,upholstery:{kind:'pillow'}}];
  db.customers=[{id:'w1',name:'ورشة الأمل',phone:'011',balance:2400},{id:'w2',name:'ورشة النور',phone:'012',balance:900}];_rebuildProdIdx();_rebuildCustIdx();
  const ago=k=>new Date(Date.now()-k*864e5).toISOString().slice(0,10);
  db.sales=[{id:'a',no:1,date:today(),ts:new Date().toISOString(),branch:'main',customerId:'w1',customerName:'ورشة الأمل',items:[{pid:'r1',qty:3.5,price:140,cost:80},{pid:'pl',qty:2,price:90,cost:50}],total:670,payMethod:'cash'},
    {id:'b',no:2,date:today(),ts:new Date().toISOString(),branch:'main',items:[{pid:'f1',qty:0.432,price:5000,cost:3000}],total:2160,payMethod:'cash'},
    {id:'c',no:3,date:ago(2),ts:new Date().toISOString(),branch:'main',items:[{pid:'r1',qty:10,price:140,cost:80}],total:1400,payMethod:'cash'},
    {id:'d',no:4,date:ago(9),ts:new Date().toISOString(),branch:'main',items:[{pid:'r1',qty:50,price:140,cost:80}],total:7000,payMethod:'cash'},
    {id:'v',no:5,date:today(),ts:new Date().toISOString(),branch:'main',voided:{reason:'تصحيح'},items:[{pid:'r1',qty:99,price:140,cost:80}],total:1,payMethod:'cash'}];
  db.purchases=[{id:'p1',no:1,date:ago(3),ts:new Date().toISOString(),branch:'main',supplierId:'s1',supplierName:'مصنع المحلة',items:[{pid:'r1',qty:20,price:80}],total:1600,payMethod:'cash'}];
  db.stockMoves=[{id:'m1',date:ago(3),pid:'r1',name:'قطيفة ملكي',delta:20,kind:'in',balance:20,branch:'main',branchBalance:20,note:'شراء #1',ref:'p1'},
    {id:'m2',date:today(),pid:'r1',name:'قطيفة ملكي',delta:-3.5,kind:'out',balance:16.5,branch:'main',branchBalance:16.5,note:'بيع #1',ref:'a'}];};

test('the fabric shop dashboard shows today in metres, cubic metres and pieces, the last 7 days and workshop money',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(seed);
  await page.evaluate(()=>go('dashboard'));
  const panel=page.locator('#snsUpholsteryDay');
  await expect(panel.locator('[data-up="fabric"] b')).toHaveText('3.5 م');
  await expect(panel.locator('[data-up="fabric"] em')).toContainText('13.5 م');
  await expect(panel.locator('[data-up="foam"] b')).toHaveText('0.432 م³');
  await expect(panel.locator('[data-up="pieces"] b')).toHaveText('2 قطعة');
  await expect(panel.locator('[data-up="owed"] b')).toContainText('3,300.00');
  await expect(panel.locator('[data-up="owed"]')).toContainText('ورشة الأمل');
  await panel.getByRole('button',{name:'أعمار الديون'}).click();
  expect(await page.evaluate(()=>current)).toBe('aging');
  expect(errors).toEqual([]);
});

test('the shop dashboard panel is only for the fabric activity, and hides workshop money from roles without customers',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(seed);
  const r=await page.evaluate(()=>{db.settings.role='stockkeeper';go('dashboard');const keeper=document.getElementById('snsUpholsteryDay');
    const owed=!!keeper?.querySelector('[data-up="owed"]');db.settings.role='manager';snsSetActivity('supermarket');go('dashboard');return {keeper:!!keeper,owed,market:!!document.getElementById('snsUpholsteryDay')};});
  expect(r).toEqual({keeper:true,owed:false,market:false});
  expect(errors).toEqual([]);
});

test('the roll stock history names who bought from it and which supplier it came from',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(seed);
  await page.evaluate(()=>stockHistory('r1'));
  const rows=page.locator('#modal tbody tr');
  await expect(rows.first()).toContainText('للعميل ورشة الأمل');
  await expect(rows.nth(1)).toContainText('من المورد مصنع المحلة');
  expect(errors).toEqual([]);
});

test('on a phone the expenses log and the cash book are full-width cards',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  const errors=await openShop(page);
  const r=await page.evaluate(async()=>{
    db.expenses=[{id:'e1',date:today(),ts:new Date().toISOString(),cat:'كهرباء',note:'فاتورة الكهرباء لشهر ديسمبر',amount:500,acct:'cash',branch:'main'}];
    db.cash=[{id:'c1',type:'in',amount:1400,note:'تحصيل من ورشة الأمل',date:today(),ts:new Date().toISOString(),acct:'cash',user:'المدير'},{id:'c2',type:'out',amount:500,note:'مصروف كهرباء',date:today(),ts:new Date().toISOString(),acct:'cash',user:'المدير'}];
    go('expenses');const t=document.querySelector('.sns-exp-cards');const panel=t.closest('.panel');
    const exp={scroll:t.scrollWidth-t.parentElement.clientWidth,panel:panel.getBoundingClientRect().width,amount:getComputedStyle(t.querySelector('.sns-e-amt')).display};
    go('treasury');const c=document.querySelector('#snsTreasuryMovements table');const row=[...c.querySelectorAll('tbody tr')].find(x=>x.innerText.includes('تحصيل'));
    return {exp,cash:c.scrollWidth-c.parentElement.clientWidth,inShown:getComputedStyle(row.querySelector('.sns-k-in')).display,outShown:getComputedStyle(row.querySelector('.sns-k-out')).display,head:getComputedStyle(c.querySelector('thead')).display};});
  expect(r.exp.scroll).toBeLessThanOrEqual(1);
  expect(r.exp.panel).toBeGreaterThan(330);
  expect(r.exp.amount).not.toBe('none');
  expect(r).toMatchObject({cash:0,outShown:'none',head:'none'});
  expect(r.inShown).not.toBe('none');
  await expect(page.locator('#snsTreasuryMovements tr',{hasText:'تحصيل'}).locator('.sns-k-in')).toContainText('1,400.00');
  expect(errors).toEqual([]);
});
