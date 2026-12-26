const { test, expect } = require('@playwright/test');
test.use({ serviceWorkers: 'block', timezoneId: 'Africa/Cairo' });

// r105 — تقرير المالك اليومي على الواتساب: ملخص التنجيد وفلوس الورش، ومن غير مصطلحات المطاعم ولا &amp;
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


const sale=(id,customerId,items,total)=>({id,no:+id.slice(1),date:today(),ts:new Date().toISOString(),branch:'main',customerId,items,sub:total,total,cost:0,profit:0,payMethod:customerId?'credit':'cash',paidAmount:customerId?0:total,dueAmount:customerId?total:0,acct:'cash'});

test('the owner daily report adds fabric metres, raw foam cubic metres, pieces and money owed by workshops',async({page})=>{
  const errors=await openShop(page);
  const msg=await page.evaluate(sale=>{const mk=new Function('return '+sale)();
    db.settings.company='أقمشة & إسفنج النور';
    db.customers[0].balance=4200;db.customers[1].balance=1500;db.customers.push({id:'w3',name:'ورشة السلام',balance:900},{id:'w4',name:'ورشة الفجر',balance:300},{id:'c0',name:'عميل دافع',balance:0});
    db.sales.push(mk('s1','w1',[{pid:'r1',name:'قطيفة',qty:3.5,price:140,cost:80}],490),mk('s2','',[{pid:'rb',name:'فوم',qty:0.432,price:5000,cost:3000}],2160),
      mk('s3','',[{pid:'half',name:'نص لوح',qty:2,price:800,cost:500},{pid:'st',name:'ستارة',qty:5,price:310,cost:200}],3150),
      {...mk('s4','',[{pid:'r1',name:'قطيفة',qty:10,price:140,cost:80}],1400),voided:{reason:'تصحيح'}},
      {...mk('s5','',[{pid:'r1',name:'قطيفة',qty:7,price:140,cost:80}],980),date:'2026-01-01'});
    eodWaReport();return window.__wa.at(-1);},sale.toString());
  expect(msg).toContain('أقمشة & إسفنج النور');
  expect(msg).not.toContain('&amp;');
  expect(msg).toContain('🧵 *التنجيد النهارده*');
  expect(msg).toContain('قماش متباع: 3.5 م');
  expect(msg).toContain('إسفنج خام متباع: 0.432 م³');
  expect(msg).toContain('ألواح ومخدات ومراتب: 2 قطعة');
  expect(msg).toContain('فلوس برة عند الورش والعملاء*: 6,900.00 ج.م (4)');
  expect(msg).toContain('ورشة الأمل 4,200.00 ج.م | ورشة النور 1,500.00 ج.م | ورشة السلام 900.00 ج.م');
  expect(msg).not.toContain('ورشة الفجر');
  expect(msg).toContain('تكلفة البضاعة المباعة');
  expect(msg).not.toContain('FC:');
  expect(errors).toEqual([]);
});

test('a restaurant keeps its food-cost line and gets no upholstery block',async({page})=>{
  const errors=await openShop(page);
  const msg=await page.evaluate(()=>{snsSetActivity('restaurant');db.customers[0].balance=500;eodWaReport();return window.__wa.at(-1);});
  expect(msg).toContain('FC:');
  expect(msg).not.toContain('التنجيد النهارده');
  expect(msg).not.toContain('فلوس برة عند الورش');
  expect(errors).toEqual([]);
});
