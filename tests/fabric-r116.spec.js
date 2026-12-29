const { test, expect } = require('@playwright/test');
test.use({ serviceWorkers: 'block', timezoneId: 'Africa/Cairo' });

// r116 — تصفية حساب المورد/الورشة من غير فاتورة، ودفعة مقدمة من ورشة مش عليها حاجة (الخادم مجرّب في tools/test-party-settle-r116.js)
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











const seed=()=>{db.suppliers=[{id:'s1',name:'مصنع المحلة',phone:'012',balance:10000,openingBalance:10000,openingDate:today()}];
  db.customers=[{id:'w1',name:'ورشة الأمل',phone:'011',balance:1000,openingBalance:1000,openingDate:today()},{id:'w2',name:'ورشة النور',phone:'013',balance:0}];_rebuildCustIdx();
  window.snsPBReady=()=>true;};

for(const [w,dark] of [[1280,false],[390,false],[390,true]])test(`the settle screen explains every step before posting (${w} ${dark?'dark':'light'})`,async({page})=>{
  await page.setViewportSize({width:w,height:w>500?800:844});
  const errors=await openShop(page);await page.evaluate(seed);
  if(dark)await page.evaluate(()=>document.body.classList.add('dark'));
  await page.evaluate(()=>{go('suppliers');});
  await page.locator('#snsSupplierList').getByRole('button',{name:/تصفية/}).click();
  const form=page.locator('[data-settle-account]');
  await expect(form).toContainText('عليك للمورد');
  await form.locator('[name=paid]').fill('9500');
  await form.locator('[name=nature]').selectOption('real');
  await form.locator('[name=reason]').fill('تصفية حساب آخر السنة');
  const preview=form.locator('[data-settle-preview]');
  await expect(preview).toContainText('9,500.00');
  await expect(preview).toContainText('500.00');
  await expect(preview).toContainText('خصم مكتسب من الموردين');
  await expect(preview).toContainText('الحساب صفر');
  await expect(form.locator('[type=submit]')).toBeEnabled();
  const fits=await page.evaluate(()=>{const m=document.querySelector('#modalBg.open .modal');return m.scrollWidth<=m.clientWidth+1&&document.documentElement.scrollWidth<=innerWidth+1;});
  expect(fits).toBe(true);
  await page.screenshot({path:`test-results/r116-settle-${w}-${dark?'dark':'light'}.png`});
  // a discount above the balance is refused on screen
  await form.locator('[name=mode]').selectOption('discount');await form.locator('[name=amount]').fill('20000');
  await expect(preview).toContainText('أكبر من الرصيد');await expect(form.locator('[type=submit]')).toBeDisabled();
  expect(errors).toEqual([]);
});

test('without the server the settle screen says why instead of failing silently, and a cashier never sees it',async({page})=>{
  const errors=await openShop(page);await page.evaluate(seed);
  await page.evaluate(()=>{window.snsPBReady=()=>false;snsSettleAccount('suppliers','s1');});
  await expect(page.locator('#toast')).toContainText('محتاجة نت');
  await expect(page.locator('[data-settle-account]')).toHaveCount(0);
  await page.evaluate(()=>{db.settings.role='cashier';CURRENT_ROLE='cashier';go('customers');});
  expect(await page.evaluate(()=>document.body.innerText.includes('تصفية'))).toBe(false);
  expect(errors).toEqual([]);
});

test('a workshop with nothing due can pay in advance from its row, and the statement shows it in its favour',async({page})=>{
  const errors=await openShop(page);await page.evaluate(seed);
  await page.evaluate(()=>{window.promptBox=async()=>'300';window.fatAskAccount=async()=>'cash';go('customers');});
  const row=page.locator('#content tr',{hasText:'ورشة النور'});
  await row.getByRole('button',{name:'دفعة مقدمة'}).click();
  await expect.poll(()=>page.evaluate(()=>findCustomer('w2').balance)).toBe(-300);
  const stmt=await page.evaluate(()=>snsPartyStatementRows('customer',findCustomer('w2')).reduce((s,r)=>s+(+r.debit||0)-(+r.credit||0),0));
  expect(stmt).toBe(-300);
  expect(await page.evaluate(()=>fatTrialBalance('','').balanced)).toBe(true);
  expect(errors).toEqual([]);
});

test('after a settlement the open invoices stop showing an amount that was already settled',async({page})=>{
  const errors=await openShop(page);await page.evaluate(seed);
  const html=await page.evaluate(()=>{const c=findCustomer('w1');c.balance=950;c.openingBalance=0;
    db.sales=[{id:'a',no:1,date:today(),customerId:'w1',customerName:c.name,items:[],total:1000,paidAmount:0,dueAmount:1000,payMethod:'credit',branch:'main'}];
    return snsStatementOpenInvoices(c);});
  expect(html).toContain('950.00');expect(html).not.toContain('<b>1,000.00</b>');
  expect(errors).toEqual([]);
});
