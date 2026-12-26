const { test, expect } = require('@playwright/test');
test.use({ serviceWorkers: 'block', timezoneId: 'Africa/Cairo' });

// r112 — المرتجعات وعروض الأسعار على الموبايل كروت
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
  db.returns=[{id:'r1',no:1,date:today(),branch:'main',type:'sale',refNo:12,refId:'x',partyName:'ورشة الأمل للتنجيد والمفروشات الحديثة',total:420,items:[]},
    {id:'r2',no:2,date:today(),branch:'main',type:'purchase',refNo:3,refId:'y',partyName:'مصنع المحلة',total:1600,items:[]}];
  db.quotes=[{id:'q1',no:1,date:today(),customerName:'ورشة النور للأنتريهات',total:5200,status:'open',items:[{pid:'r1',name:'قطيفة ملكي',qty:10,price:140}]},
    {id:'q2',no:2,date:today(),customerName:'',total:900,status:'converted',items:[{pid:'r1',name:'قطيفة ملكي',qty:5,price:140}]}];};
const fits=()=>document.documentElement.scrollWidth<=innerWidth+1&&[...document.querySelectorAll('#content tr')].every(tr=>tr.getBoundingClientRect().right<=innerWidth+1);

for(const dark of [false,true])test(`returns and quotes fit a 390 phone as cards (${dark?'dark':'light'})`,async({page})=>{
  await page.setViewportSize({width:390,height:844});
  const errors=await openShop(page);
  await page.evaluate(seed);
  if(dark)await page.evaluate(()=>{document.body.classList.add('dark');});
  await page.evaluate(()=>go('returns'));
  const ret=page.locator('#content table.sns-ret-cards');
  await expect(ret.locator('thead')).toBeHidden();
  await expect(ret.locator('tbody tr').last()).toContainText('ورشة الأمل');
  await expect(ret.locator('td.sns-r-total').first()).toBeVisible();
  expect(await page.evaluate(fits)).toBe(true);
  await page.screenshot({path:`test-results/r112-returns-390-${dark?'dark':'light'}.png`,fullPage:true});
  await page.evaluate(()=>go('quotes'));
  const q=page.locator('#content table.sns-quote-cards');
  await expect(q.locator('thead')).toBeHidden();
  await expect(q.locator('tbody tr').last()).toContainText('ورشة النور');
  await expect(q.locator('tbody tr').last().getByRole('button',{name:'تحويل لفاتورة'})).toBeVisible();
  expect(await page.evaluate(fits)).toBe(true);
  await page.screenshot({path:`test-results/r112-quotes-390-${dark?'dark':'light'}.png`,fullPage:true});
  expect(errors).toEqual([]);
});

test('returns and quotes stay a normal table on a computer',async({page})=>{
  await page.setViewportSize({width:1280,height:800});
  const errors=await openShop(page);
  await page.evaluate(seed);
  await page.evaluate(()=>go('returns'));
  await expect(page.locator('#content table.sns-ret-cards thead')).toBeVisible();
  await page.screenshot({path:'test-results/r112-returns-1280.png'});
  await page.evaluate(()=>go('quotes'));
  await expect(page.locator('#content table.sns-quote-cards thead')).toBeVisible();
  expect(errors).toEqual([]);
});

test('on a phone, the return form, the stock count and a journal entry name their own columns, not qty/price/total',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  const errors=await openShop(page);
  await page.evaluate(()=>{window.__before=(sel,i)=>{const td=document.querySelector(sel)?.querySelectorAll('tbody tr')[0]?.children[i];return td?getComputedStyle(td,'::before').content:'missing';};
    db.sales=[{id:'s1',no:1,date:today(),ts:new Date().toISOString(),branch:'main',customerId:'w1',customerName:'ورشة الأمل',items:[{pid:'r1',name:'قطيفة ملكي',qty:3,price:140,cost:80}],total:420,paid:420,payMethod:'cash'}];
    go('sales');returnForm('sale','s1');});
  await expect.poll(()=>page.evaluate(()=>__before('.modal table.inv-items',2))).toBe('"مرتجع سابق"');
  expect(await page.evaluate(()=>__before('.modal table.inv-items',1))).toBe('"الأصلية"');
  expect(await page.evaluate(()=>__before('.modal table.inv-items',3))).toBe('"يمكن إرجاعه"');
  await page.screenshot({path:'test-results/r112-return-form-390.png'});
  await page.evaluate(()=>{closeModal();go('products');stockCountForm();});
  await expect.poll(()=>page.evaluate(()=>__before('.modal table.inv-items',2))).toBe('"الفعلي"');
  expect(await page.evaluate(()=>__before('.modal table.inv-items',1))).toBe('"بالنظام"');
  await page.screenshot({path:'test-results/r112-stockcount-390.png'});
  await page.evaluate(()=>{closeModal();fatJournalEntryModal();});
  await expect.poll(()=>page.evaluate(()=>__before('.modal table.inv-items',1))).toBe('"مدين"');
  expect(await page.evaluate(()=>__before('.modal table.inv-items',2))).toBe('"دائن"');
  // the sale invoice keeps its own labels
  await page.evaluate(()=>{closeModal();invoiceForm('sale');});
  await page.waitForTimeout(200);
  const inv=await page.evaluate(()=>{const t=document.querySelector('.modal table.inv-items');return {own:t.classList.contains('sns-own-labels'),rows:t.querySelectorAll('tbody tr').length};});
  expect(inv.own).toBe(false);
  if(inv.rows)expect(await page.evaluate(()=>__before('.modal table.inv-items',2))).toBe('"السعر"');
  expect(errors).toEqual([]);
});

test('a workshop statement fits a phone with debit, credit and balance readable, and still prints as a table',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  const errors=await openShop(page);
  await page.evaluate(()=>{const t=new Date().toISOString();
    db.customers[0].balance=220;_rebuildCustIdx();
    db.sales=[{id:'s1',no:7,date:today(),ts:t,branch:'main',customerId:'w1',customerName:'ورشة الأمل',items:[{pid:'r1',name:'قطيفة ملكي',qty:3,price:140,cost:80}],total:420,paid:200,dueAmount:220,payMethod:'credit'}];
    statement('customer','w1');});
  const table=page.locator('.modal table.sns-st-table');
  await expect(table.locator('thead')).toBeHidden();
  const sale=table.locator('tbody tr').filter({hasText:'#7'});
  await expect(sale.locator('td.sns-st-dr')).toBeVisible();
  await expect(sale.locator('td.sns-st-dr')).toContainText('420.00');
  await expect(sale.locator('td.sns-st-bal')).toBeVisible();
  const fit=await page.evaluate(()=>{const t=document.querySelector('.modal table.sns-st-table');const m=document.querySelector('.modal');
    const box=m.getBoundingClientRect();
    return {scroll:t.scrollWidth<=t.clientWidth+1,inside:[...t.querySelectorAll('td')].filter(td=>td.offsetParent).every(td=>{const r=td.getBoundingClientRect();return r.left>=box.left-1&&r.right<=box.right+1;})};});
  expect(fit).toEqual({scroll:true,inside:true});
  await page.waitForTimeout(600);await page.screenshot({path:'test-results/r112-statement-390.png'});
  await page.evaluate(()=>document.body.classList.add('dark'));await page.waitForTimeout(600);
  expect(await page.evaluate(()=>getComputedStyle(document.querySelector('.modal table.sns-st-table tr')).backgroundColor)).not.toBe('rgb(255, 255, 255)');
  expect(await page.evaluate(()=>getComputedStyle(document.querySelector('.modal .inv-totals .row.grand')).color)).toBe('rgb(157, 184, 230)');
  await page.screenshot({path:'test-results/r112-statement-390-dark.png'});
  await page.evaluate(()=>document.body.classList.remove('dark'));
  await page.emulateMedia({media:'print'});
  expect(await page.evaluate(()=>getComputedStyle(document.querySelector('.modal table.sns-st-table tr')).display)).toBe('table-row');
  await page.evaluate(()=>document.body.classList.add('dark'));
  expect(await page.evaluate(()=>getComputedStyle(document.querySelector('.modal .inv-totals .row.grand')).color)).not.toBe('rgb(157, 184, 230)');
  expect(errors).toEqual([]);
});
