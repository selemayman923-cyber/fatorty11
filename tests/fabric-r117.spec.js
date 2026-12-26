const { test, expect } = require('@playwright/test');
test.use({ serviceWorkers: 'block', timezoneId: 'Africa/Cairo' });

// r117 — بلاغ العميل «المساحة اتملت 100% — اعمل أرشفة فورًا»: التحذير كان بيقيس النسخة السريعة (localStorage) مش مساحة الجهاز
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











// يملا localStorage بنسخ حسابات تانية (زي جهاز اتدخل عليه بأكتر من حساب) لحد ما يقرب يتملي
const stuff=async(page,chars)=>page.evaluate(chars=>{const chunk='x'.repeat(500000);let left=chars,i=0;
  while(left>0){const n=Math.min(left,chunk.length);try{localStorage.setItem('hesaby_cache_other'+i+':org'+i,chunk.slice(0,n));}catch(_){break;}left-=n;i++;}
  return fatStorageInfo().pct;},chars);

test('a nearly full quick copy no longer tells the owner to archive now; the warning follows the real device storage',async({page})=>{
  const errors=await openShop(page);
  const pct=await stuff(page,2300000);
  expect(pct).toBeGreaterThanOrEqual(85);
  // the app opens again with that localStorage — record every message it shows
  await page.addInitScript(()=>{window.__toasts=[];document.addEventListener('DOMContentLoaded',()=>{const t=document.getElementById('toast');
    if(t)new MutationObserver(()=>window.__toasts.push(t.textContent)).observe(t,{childList:true,characterData:true,subtree:true});});});
  await page.reload();await page.waitForTimeout(5000);
  const toast=(await page.evaluate(()=>window.__toasts||[])).join(' | ');
  expect(toast).not.toContain('اتملت');expect(toast).not.toContain('أرشفة');
  expect(errors).toEqual([]);
});

test('the settings bar shows the real device storage and explains where the full copy is',async({page})=>{
  const errors=await openShop(page);
  await stuff(page,2300000);
  await page.evaluate(()=>go('settings'));
  const bar=page.locator('.fat-storage-bar');
  await expect(bar).toContainText('من');await expect(bar).toContainText('مخزن الجهاز الكبير');await expect(bar).not.toContainText('IndexedDB');
  await expect(bar).toContainText('اختياري');
  await expect(bar).not.toContainText('اعمل أرشفة');
  // الشريط في تبويب «النسخ والأمان» — زي ما صاحب المحل هيفتحه
  const tab=page.locator('#content button, #content [role=tab]').filter({hasText:'النسخ والأمان'});
  for(let i=0;i<await tab.count()&&!(await bar.isVisible());i++)await tab.nth(i).click().catch(()=>{});
  await expect(bar).toBeVisible();
  for(const [w,theme] of [[1280,'light'],[1280,'dark'],[390,'light'],[390,'dark']]){
    await page.setViewportSize({width:w,height:800});
    await page.evaluate(t=>document.body.classList.toggle('dark',t==='dark'),theme);
    await bar.scrollIntoViewIfNeeded();await page.waitForTimeout(150);
    await bar.screenshot({path:`review-evidence/r117-storage-bar-${w}-${theme}.png`});
  }
  expect(errors).toEqual([]);
});

for(const mode of ['online','offline'])test(`when the quick copy is full, saving clears other accounts copies instead of failing, and keeps this shop (${mode})`,async({page})=>{
  const errors=await openShop(page);
  const r=await page.evaluate(async mode=>{
    if(mode==='offline'){localStorage.setItem('fat_mode','offline');localStorage.setItem('hesaby_cache_offline_bak','z'.repeat(400000));}
    else{CURRENT_UID='owner-1';CURRENT_ORG='shop-1';}
    // نملا لحد آخر حرف، عشان حفظ المحل نفسه مايلاقيش مكان
    let i=0;for(const size of [500000,50000,5000,500,50]){const chunk='y'.repeat(size);try{for(;;i++)localStorage.setItem('hesaby_cache_old'+i+':orgX',chunk);}catch(_){i++;}}
    const key=snsCacheKey();db.products.push({id:'new1',name:'قطيفة جديدة',qty:1,bq:{main:1},price:1,cost:1});
    let threw=false;try{cacheLocal();}catch(_){threw=true;}
    await new Promise(r=>setTimeout(r,300));
    const saved=JSON.parse(localStorage.getItem(key)||'{}');
    const idb=JSON.parse(await fatIdbGet(key)||'{}');
    const others=Object.keys(localStorage).filter(k=>/^hesaby_cache_old/.test(k)).length;
    return {key,threw,hasNew:(saved.products||[]).some(p=>p.id==='new1'),idbNew:(idb.products||[]).some(p=>p.id==='new1'),others,
      bak:localStorage.getItem('hesaby_cache_offline_bak')!==null,critical:!!window._storageCritical,dialog:!!document.querySelector('#dlg.open, #dlg[open]')};},mode);
  expect(r.threw).toBe(false);expect(r.hasNew).toBe(true);expect(r.idbNew).toBe(true);expect(r.others).toBe(0);
  expect(r.critical).toBe(false);expect(r.dialog).toBe(false);
  if(mode==='offline')expect(r.bak).toBe(false);
  expect(errors).toEqual([]);
});

// خريطة r117 #13: «يوقف ورشة عن الآجل» — قبل كده «حد الائتمان 0 = بدون حد»، مفيش طريقة توقف الآجل
test('the owner can suspend a workshop from credit: the POS refuses credit with a next step, cash still sells',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{go('customers');partyForm('customer','w1');});
  await page.locator('#p_cstop').check();
  await page.evaluate(()=>saveParty('customer','w1'));
  await expect.poll(()=>page.evaluate(()=>findCustomer('w1').creditStop)).toBe(true);
  await page.evaluate(()=>go('customers'));
  await expect(page.locator('#content')).toContainText('آجل موقوف');
  await page.screenshot({path:'review-evidence/r117-credit-stop-list-1280.png'});
  await page.evaluate(()=>{db.products.push({id:'x1',name:'دبابيس تنجيد',unit:'علبة',qty:50,bq:{main:50},price:10,cost:5});_rebuildProdIdx();closeModal();go('pos');posTap('x1');});
  await expect.poll(()=>page.evaluate(()=>cart.length)).toBe(1);
  await page.evaluate(()=>{const s=document.getElementById('posCustomer');s.value='w1';s.dispatchEvent(new Event('change',{bubbles:true}));
    const p=document.getElementById('posPay');p.value='credit';p.dispatchEvent(new Event('change',{bubbles:true}));});
  const n=await page.evaluate(()=>db.sales.length);
  await page.evaluate(()=>posCheckout());
  await expect(page.locator('#toast')).toContainText('البيع بالأجل موقوف');
  await expect(page.locator('#toast')).toContainText('ادفع كاش');
  expect(await page.evaluate(()=>db.sales.length)).toBe(n);
  await page.evaluate(()=>{const p=document.getElementById('posPay');p.value='cash';p.dispatchEvent(new Event('change',{bubbles:true}));posCheckout();});
  await expect.poll(()=>page.evaluate(()=>db.sales.length)).toBe(n+1);
  expect(await page.evaluate(()=>findCustomer('w1').balance)).toBe(0);
  expect(errors).toEqual([]);
});

// خريطة r117 #26: «سلفة أو قرض للمحل» — قبل كده الإيداع كان «من المالك» أو «إيراد آخر» بس، فالقرض كان بيتسجل ربح
test('a loan to the shop is a liability, not income; repaying it is not an expense; the cash flow shows owner and loan rows',async({page})=>{
  const errors=await openShop(page);
  const move=async(type,offset,amount,note)=>{
    await page.evaluate(t=>{go('treasury');cashForm(t);},type);
    await page.locator('#c_offset').selectOption(offset);
    await page.locator('#c_amt').fill(String(amount));await page.locator('#c_note').fill(note);
    await page.evaluate(t=>saveCash(t),type);
  };
  await move('in','3100',5000,'رأس مال');
  await move('in','2400',20000,'سلفة من الحاج سعيد');
  await move('out','2400',3000,'قسط السلفة');
  await move('out','3200',1000,'مسحوبات');
  const r=await page.evaluate(()=>{const tb=fatTrialBalance('','');const pl=typeof fatIncomeStatement==='function'?fatIncomeStatement('',''):null;
    const bal=code=>r2(db.cash.flatMap(m=>m.postingLines||[]).filter(l=>String(l.code)===code).reduce((s,l)=>s+(+l.debit||0)-(+l.credit||0),0));
    const cf=fatCashFlow('','');
    return {balanced:tb.balanced,loan:bal('2400'),income:bal('4200'),exp:bal('5200'),cash:cashBalance(),cfIn:cf.totalIn,cfOut:cf.totalOut,
      purposes:db.cash.map(m=>m.cashPurpose),html:fatRenderCF('','')};});
  expect(r.purposes).toEqual(['ownerDeposit','loanIn','loanRepay','ownerWithdrawal']);
  expect(r.loan).toBe(-17000);expect(r.income).toBe(0);expect(r.exp).toBe(0);
  expect(r.cash).toBe(21000);expect(r.balanced).toBe(true);
  expect([r.cfIn,r.cfOut]).toEqual([25000,4000]);
  for(const label of ['إيداعات المالك','قروض وسلف للمحل','سداد قروض','مسحوبات المالك'])expect(r.html).toContain(label);
  expect(errors).toEqual([]);
});

// خريطة r117 #21: «يغيّر وحدة صنف عليه رصيد» — قبل كده بيتغيّر الاسم بس من غير ما يقول إن 300 قطعة هتبقى «300 كرتونة»
test('changing the unit of an item that has stock warns that the quantity is not converted; saying no keeps it',async({page})=>{
  const errors=await openShop(page);
  const run=async answer=>page.evaluate(async answer=>{window.__asked='';window.confirmBox=async m=>{window.__asked=m;return answer;};
    go('products');productForm('st');document.getElementById('f_unit').value='كرتونة';saveProduct('st');await new Promise(r=>setTimeout(r,50));try{closeModal();}catch(_){}
    return {asked:window.__asked,unit:findProduct('st').unit,qty:findProduct('st').qty};},answer);
  let r=await run(false);
  expect(r.asked).toContain('300 قطعة');expect(r.asked).toContain('300 كرتونة');expect(r.asked).toContain('مش بتتحوّل');
  expect([r.unit,r.qty]).toEqual(['قطعة',300]);
  r=await run(true);
  expect([r.unit,r.qty]).toEqual(['كرتونة',300]);
  expect(errors).toEqual([]);
});
