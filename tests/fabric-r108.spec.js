const { test, expect } = require('@playwright/test');
test.use({ serviceWorkers: 'block', timezoneId: 'Africa/Cairo' });

// r108 — الموردين وقايمة الفواتير على الموبايل كروت، وهامش الربح بدل FC% في تقارير المحل، وشارات الوضع الليلي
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





const seed=()=>{window.fits=()=>{const t=document.querySelector('#content table');return {scroll:t.scrollWidth-t.parentElement.clientWidth,head:getComputedStyle(t.querySelector('thead')).display};};db.suppliers=[{id:'s1',name:'مصنع المحلة للنسيج',phone:'0100000000',balance:3000},{id:'s2',name:'فوم مصر',phone:'0122',balance:0}];
  const it=[{pid:'r1',name:'قطيفة ملكي · T-7 / كحلي — 3 م',qty:3,price:140,cost:80}];
  db.sales=[{id:'x1',no:12,devNo:'A-12',date:today(),ts:new Date().toISOString(),branch:'main',customerId:'w1',customerName:'ورشة الأمل',items:it,sub:420,total:420,cost:240,paidAmount:0,dueAmount:420,payMethod:'credit',acct:'cash',profit:180}];};

test('on a phone suppliers and the sales invoice list are cards that fit the screen',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  const errors=await openShop(page);
  await page.evaluate(seed);
  const sup=await page.evaluate(()=>{go('suppliers');return fits();});
  expect(sup).toEqual({scroll:0,head:'none'});
  await expect(page.locator('#content tr',{hasText:'مصنع المحلة'}).locator('.sns-pb-net')).toContainText('3,000.00');
  await expect(page.locator('#content tr',{hasText:'مصنع المحلة'}).getByRole('button',{name:'كشف حساب'})).toBeVisible();
  const sales=await page.evaluate(()=>{go('sales');return fits();});
  expect(sales).toEqual({scroll:0,head:'none'});
  const card=page.locator('#content tr',{hasText:'ورشة الأمل'});
  await expect(card.locator('.sns-i-no')).toContainText('#A-12');
  await expect(card.locator('.sns-i-total')).toContainText('420.00');
  await card.getByRole('button',{name:'عرض'}).click();
  await expect(page.locator('#modal')).toContainText('ورشة الأمل');
  expect(errors).toEqual([]);
});

test('on a computer suppliers and invoices keep their full tables',async({page})=>{
  await page.setViewportSize({width:1280,height:800});
  const errors=await openShop(page);
  await page.evaluate(seed);
  const r=await page.evaluate(()=>{go('suppliers');const a=fits();go('sales');const b=fits();return [a.head,b.head,document.querySelectorAll('#content table thead th').length];});
  expect(r[0]).not.toBe('none');expect(r[1]).not.toBe('none');expect(r[2]).toBeGreaterThanOrEqual(7);
  expect(errors).toEqual([]);
});

test('the fabric shop reports show profit margin %, and a restaurant keeps food cost FC%',async({page})=>{
  const errors=await openShop(page);
  const r=await page.evaluate(()=>{const it=[{pid:'r1',name:'قطيفة',qty:3,price:140,cost:80}];
    db.sales=[{id:'x1',no:1,date:today(),ts:new Date().toISOString(),branch:'main',items:it,sub:420,total:420,cost:240,profit:180,payMethod:'cash',acct:'cash'}];
    const shop=catPLPanel(today(),today())+shiftComparePanel(today(),today());snsSetActivity('restaurant');const food=catPLPanel(today(),today());return {shop,food};});
  expect(r.shop).not.toContain('FC%');
  expect(r.shop).toContain('هامش الربح %');
  expect(r.shop).toContain('42.9%');
  expect(r.food).toContain('FC%');
  expect(r.food).toContain('57.1%');
  expect(errors).toEqual([]);
});

test('status badges are readable in dark mode',async({page})=>{
  const errors=await openShop(page);
  const ratios=await page.evaluate(()=>{document.body.classList.add('dark');
    const lum=c=>{const v=c.match(/[\d.]+/g).slice(0,3).map(x=>{x=+x/255;return x<=0.03928?x/12.92:((x+0.055)/1.055)**2.4;});return 0.2126*v[0]+0.7152*v[1]+0.0722*v[2];};
    const mix=(fg,bg,page)=>{const f=bg.match(/[\d.]+/g).map(Number);const a=f.length>3?f[3]:1;const p=page.match(/[\d.]+/g).map(Number);return 'rgb('+[0,1,2].map(i=>Math.round(f[i]*a+p[i]*(1-a))).join(',')+')';};
    const pageBg=getComputedStyle(document.querySelector('.panel')||document.body).backgroundColor;
    const out={};for(const c of ['ok','info','danger']){const b=document.createElement('span');b.className='badge '+c;b.textContent='x';document.getElementById('content').appendChild(b);const cs=getComputedStyle(b);
      const L1=lum(cs.color),L2=lum(mix(cs.color,cs.backgroundColor,pageBg));out[c]=(Math.max(L1,L2)+0.05)/(Math.min(L1,L2)+0.05);}return out;});
  for(const [name,ratio] of Object.entries(ratios))expect(ratio,name).toBeGreaterThan(4.5);
  expect(errors).toEqual([]);
});
