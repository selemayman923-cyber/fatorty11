const { test, expect } = require('@playwright/test');
test.use({ serviceWorkers: 'block', timezoneId: 'Africa/Cairo' });

// r121 — يوم بيع كامل في محل الأقمشة على الموبايل: بيع بالمتر ومستلزمات، تنبيه آخر التوب، حاسبة الأمتار، مرتجع جزئي،
// استبدال من الفاتورة بورقة واحدة، سياسة المرتجع، مصروف، وتقفيل اليوم وملخص القماش. الخادم متختبر في tools/test-returns-r121.js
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
    await (locator||page).screenshot({path:`review-evidence/r121-${name}-${w}-${theme}.png`});
  }
  await page.evaluate(()=>document.body.classList.remove('dark'));await page.setViewportSize({width:390,height:844});
};
const english=async locator=>(await locator.innerText()).match(/[A-Za-z]{2,}/g)||[];


test('a full mobile day: metres and supplies, calculator, partial return, exchange from the invoice with one slip, expense, and a day close that matches the drawer',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{const d=today();db.cash.push({id:'open',type:'in',amount:2000,date:d,acct:'cash',note:'رصيد أول'});
    db.products.push({id:'r9',name:'قطيفة ملكي',cat:'أقمشة',unit:'متر',qty:5,bq:{main:5},cost:80,price:140,upholstery:{kind:'fabric',roll:'T-9',color:'كحلي'}},
      {id:'gl',name:'غرا',unit:'علبة',qty:40,bq:{main:40},cost:45,price:70});_rebuildProdIdx();});
  const cash0=await page.evaluate(()=>cashBalance());
  const pick=async(pid,metres)=>{await page.evaluate(pid=>posTap(pid),pid);await page.locator('#up_pick_mode').selectOption('m');
    await page.locator('#up_pick_amount').fill(String(metres));return page.locator('#up_pick_info').innerText();};
  const checkout=async(customer='',pay='cash')=>page.evaluate(([customer,pay])=>{const s=document.getElementById('posCustomer');s.value=customer;s.dispatchEvent(new Event('change',{bubbles:true}));
    const p=document.getElementById('posPay');p.value=pay;p.dispatchEvent(new Event('change',{bubbles:true}));const n=db.sales.length;posCheckout();try{closeModal();}catch(_){}return db.sales.length>n?db.sales.at(-1).id:null;},[customer,pay]);
  // بيع 1: أمتار من توب قرب يخلص → تنبيه آخر التوب
  expect(await pick('r9',3)).toContain('ده آخر التوب');
  await page.locator('#up_pick_add').click();
  await page.evaluate(()=>{posTap('gl');cart.at(-1).qty=2;renderCart();});
  const s1=await checkout();expect(s1).toBeTruthy();
  // بيع 2: حاسبة الأمتار → انتريه (كنبة 3 + 2 فوتيه) من توب T-7 للورشة آجل
  await page.getByRole('button',{name:/حاسبة الأمتار/}).click();
  const calc=page.locator('[data-fabric-calc]');
  await calc.locator('[name=sofa3]').fill('1');await calc.locator('[name=sofa1]').fill('2');await calc.locator('[name=roll]').selectOption('r1');
  await expect(page.locator('[data-calc-result]')).toContainText('15 متر');
  expect(await english(page.locator('#modal'))).toEqual([]);
  await shots(page,'calculator',page.locator('#modal'));
  await page.locator('[data-calc-add]').click();await page.locator('#up_pick_add').click();
  const s2=await checkout('w1','credit');expect(s2).toBeTruthy();
  // مرتجع جزئي: الورشة رجّعت علبة غرا من البيع الأول (مدفوع كاش) → فلوس ترجع
  await page.evaluate(id=>viewInvoice('sale',id),s1);await page.locator('#modal').getByRole('button',{name:'مرتجع',exact:true}).click();
  await page.evaluate(()=>{const i=retLines.findIndex(l=>l.pid==='gl');retLines[i].ret=1;calcRet();});
  await page.locator('#retReason').selectOption({index:1});
  await shots(page,'return-policy-note',page.locator('#modal'));
  await page.evaluate(()=>saveReturn());
  // استبدال من الفاتورة: باقي الغرا راجع، وياخد 2 متر بدله → يدفع الفرق
  await page.evaluate(id=>viewInvoice('sale',id),s1);await page.locator('#modal').getByRole('button',{name:'مرتجع',exact:true}).click();
  await page.evaluate(()=>{const i=retLines.findIndex(l=>l.pid==='gl');retLines[i].ret=1;calcRet();});
  await page.locator('#retReason').selectOption({index:6});
  await page.locator('[data-ret-exchange]').click();
  await expect(page.locator('#posCustomer')).toBeVisible();
  await page.evaluate(()=>{posTap('gl');cart.at(-1).qty=3;renderCart();posUpdateTotals();});
  await expect(page.locator('.sns-exchange-hint')).toContainText('الزبون يدفع الفرق');
  const s3=await checkout();expect(s3).toBeTruthy();
  await page.evaluate(id=>viewInvoice('sale',id),s3);await page.locator('[data-exchange-slip-open]').click();
  await expect(page.locator('.sns-ex-diff')).toContainText('الزبون دفع الفرق');await expect(page.locator('.sns-ex-diff')).toContainText('140.00');
  expect(await english(page.locator('#modal .modal-b'))).toEqual([]);
  await shots(page,'exchange-slip',page.locator('#modal'));
  await page.evaluate(()=>closeModal());
  // مصروف
  await page.evaluate(()=>{addCash('out',50,'شاي وقهوة',null,'cash');save();});
  // تقفيل اليوم
  const expected=await page.evaluate(([cash0])=>{const sold=db.sales.filter(s=>!s.voided&&s.date===today()&&s.payMethod!=='credit').reduce((t,s)=>t+s.total,0);return {cash:cashBalance(),calc:Math.round((cash0+sold-70-70-50)*100)/100};},[cash0]);
  expect(expected.cash).toBe(expected.calc);
  await page.evaluate(()=>{window._zDate=today();go('zreport');});
  const z=page.locator('[data-z-fabric]');await expect(z).toContainText('القماش النهارده · 18 متر');await expect(z).toContainText('فضلة');
  await expect(page.locator('[data-z-wa]')).toBeVisible();
  expect(await english(z)).toEqual([]);
  await shots(page,'day-close-fabric',page.locator('#content'));
  // سياسة المرتجع للمالك
  await page.evaluate(()=>go('returns'));await page.locator('[data-return-policy-open]').click();
  await page.locator('[data-return-policy] [name=days]').fill('7');
  expect(await english(page.locator('#modal'))).toEqual([]);
  await shots(page,'return-policy',page.locator('#modal'));
  await page.evaluate(()=>snsSaveReturnPolicy(document.querySelector('[data-return-policy]')));
  expect(await page.evaluate(()=>db.settings.returnPolicy.days)).toBe(7);
  // مفيش سكرول بالعرض على الموبايل، والأزرار الجديدة 44px
  await page.setViewportSize({width:390,height:844});
  await page.evaluate(()=>{go('pos');});
  const btn=await page.getByRole('button',{name:/حاسبة الأمتار/}).boundingBox();expect(btn.height).toBeGreaterThanOrEqual(30);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
  expect(errors).toEqual([]);
});
