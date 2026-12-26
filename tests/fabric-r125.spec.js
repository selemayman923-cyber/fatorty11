const { test, expect } = require('@playwright/test');
test.use({ serviceWorkers: 'block', timezoneId: 'Africa/Cairo' });
// r125 — فحص تاجر الأقمشة: قفل الفواتير من الرصيد المقدم، وتنبيه المتأخرات، وتقفيل اليوم المفصّل. المنطق في tools/test-credit-apply-r125.js
async function openShop(page){
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.route(/^https?:\/\/(?!localhost[:/])/,route=>route.abort());
  await page.addInitScript(()=>{localStorage.setItem('fat_mode','online');localStorage.setItem('fat_nav_nudged','1');});
  await page.route('**/vendor/supabase.min.js',route=>route.fulfill({contentType:'application/javascript',
    body:"window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})}})};"}));
  await page.goto('/index.html');await expect(page.locator('#landing')).toBeVisible();
  await page.evaluate(()=>{hideLanding();hideAuthScreen();migrate();snsSetActivity('upholstery');
    Object.assign(db.settings,{company:'أقمشة النور',role:'manager',cashierMustShift:false,termsAccepted:true,_guideShown:true,activeBranch:'main',vat:0});
    db.branches=[{id:'main',name:'الفرع الرئيسي'}];SUB={plan:'pro',status:'active'};
    db.products=[{id:'fm',name:'فوم أصفر',unit:'لوح',qty:50,bq:{main:50},cost:130,price:150}];
    db.customers=[{id:'w',name:'ورشة الأمل',phone:'01100000000',balance:-400},{id:'late',name:'ورشة متأخرة',phone:'01100000001',balance:150}];
    const sale=(id,no,cid,name,total,due,dueDate)=>({id,no,date:today(),ts:new Date().toISOString(),customerId:cid,customerName:name,total,paidAmount:total-due,dueAmount:due,dueDate,payMethod:'credit',branch:'main',
      items:[{pid:'fm',name:'فوم أصفر',qty:total/150,price:150,cost:130}],posting:{date:today(),lines:[{code:'1300',debit:due,credit:0},{code:'4100',debit:0,credit:total}]},balanceBefore:0,balanceAfter:due});
    db.sales=[sale('s1',1,'w','ورشة الأمل',600,600,'2027-01-24'),sale('s2',2,'late','ورشة متأخرة',150,150,'2020-01-01')];
    db.cash=[{id:'adv',type:'in',amount:1000,note:'دفعة مقدمة من ورشة الأمل',date:today(),acct:'cash',ref:'w',cashPurpose:'customerReceipt',postingLines:[{code:'1100',debit:1000,credit:0},{code:'1300',debit:0,credit:1000}]}];
    window.confirmBox=async()=>true;_rebuildCustIdx();_rebuildProdIdx();applyBrand();applyLang();go('customers');});
  return errors;
}
const shots=async(page,name,locator)=>{
  for(const [w,theme] of [[390,'light'],[390,'dark'],[1280,'light'],[1280,'dark']]){
    await page.setViewportSize({width:w,height:w===390?844:900});
    await page.evaluate(t=>{document.body.classList.toggle('dark',t==='dark');document.getElementById('toast').className='toast';},theme);await page.waitForTimeout(120);
    await (locator||page).screenshot({path:`review-evidence/r125-${name}-${w}-${theme}.png`});
  }
  await page.evaluate(()=>document.body.classList.remove('dark'));await page.setViewportSize({width:390,height:844});
};
const english=async locator=>(await locator.innerText()).match(/[A-Za-z]{2,}/g)||[];
const big=async locator=>{for(const el of await locator.all()){if(!await el.isVisible())continue;const b=await el.boundingBox();expect(b.height).toBeGreaterThanOrEqual(43.5);}};

test('statement offers to close open invoices from the advance, and the day close shows customer and supplier money',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>statement('customer','w'));
  const box=page.locator('[data-credit-apply]');await expect(box).toContainText('1 فاتورة لسه مكتوب عليها «باقي»');
  expect(await english(page.locator('#modal'))).toEqual([]);
  await big(box.getByRole('button'));
  await shots(page,'credit-apply',page.locator('#modal'));
  await box.getByRole('button').click();
  await expect.poll(()=>page.evaluate(()=>db.sales.find(s=>s.id==='s1').dueAmount)).toBe(0);
  expect(await page.evaluate(()=>findCustomer('w').balance)).toBe(-400);
  await page.evaluate(()=>closeModal());
  await page.evaluate(()=>go('zreport'));
  const z=page.locator('[data-z-party-money]');await expect(z).toContainText('دفعات مقدمة وتحصيل عام');
  await shots(page,'z-party-money',z);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
  expect(errors).toEqual([]);
});
