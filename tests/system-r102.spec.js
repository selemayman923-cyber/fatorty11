const { test, expect } = require('@playwright/test');
test.use({ serviceWorkers: 'block', timezoneId: 'Africa/Cairo' });

// r102 — مراجعة النظام كله: أزرار بتقع، صلاحيات، الوقت المحلي، والوضع الإنجليزي
async function openShop(page,activity='upholstery'){
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.route(/^https?:\/\/(?!localhost[:/])/,route=>route.abort());
  await page.addInitScript(()=>{localStorage.setItem('fat_mode','online');localStorage.setItem('fat_nav_nudged','1');});
  await page.route('**/vendor/supabase.min.js',route=>route.fulfill({contentType:'application/javascript',
    body:"window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})}})};"}));
  await page.goto('/index.html');await expect(page.locator('#landing')).toBeVisible();
  await page.evaluate(activity=>{hideLanding();hideAuthScreen();migrate();snsSetActivity(activity);
    Object.assign(db.settings,{company:'أقمشة النور',role:'manager',cashierMustShift:false,termsAccepted:true,_guideShown:true,activeBranch:'main',vat:0});
    db.branches=[{id:'main',name:'الفرع الرئيسي'},{id:'home',name:'مخزن البيت'}];SUB={plan:'pro',status:'active'};
    db.products=[{id:'f2',name:'فوم 2 بوصة',cat:'فوم 2"',qty:10,bq:{main:10},price:300,cost:200,unit:'لوح'},
      {id:'z',name:'سوستة',cat:'إكسسوارات',qty:40,bq:{main:40},price:15,cost:8,unit:'قطعة'}];
    db.customers=[{id:'c1',name:'ورشة الأمل',phone:'01100000000',balance:0}];
    window.confirmBox=async()=>true;window.__printed=[];
    window.open=()=>{const doc={html:'',open(){},write(h){this.html+=h;},close(){window.__printed.push(this.html);}};return {document:doc,focus(){},print(){},close(){},closed:false};};
    _rebuildProdIdx();applyBrand();applyLang();go('dashboard');},activity);
  return errors;
}

test('the work-order status tabs (open, ready, delivered, cancelled, all) switch the list instead of throwing',async({page})=>{
  const errors=await openShop(page,'workshop');
  await page.evaluate(()=>{db.serviceOrders=[{id:'o1',no:1,status:'ready',date:today(),ts:new Date().toISOString(),customerName:'عم سيد',device:'عربية',total:100,paid:0}];go('services');});
  for(const [label,value] of [['جاهزة','ready'],['تم التسليم','delivered'],['ملغية','canceled'],['الكل','all'],['المفتوحة','active']]){
    await page.locator('#content .cat-chip',{hasText:label}).first().click();
    expect(await page.evaluate(()=>svcFilter)).toBe(value);
    await expect(page.locator('#content .cat-chip.active')).toContainText(label);
  }
  expect(errors).toEqual([]);
});

test('a category with an inch mark in its name can be picked at the till, bulk-classified and deleted',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>go('pos'));
  await page.locator('#posCatBar button',{hasText:'فوم 2"'}).click();
  expect(await page.evaluate(()=>posCatFilter)).toBe('فوم 2"');
  await expect(page.locator('.pos-card[data-pid="f2"]')).toBeVisible();
  await expect(page.locator('.pos-card[data-pid="z"]')).toHaveCount(0);

  await page.evaluate(()=>bulkClassifyModal());
  await page.locator('#modal button[data-cat="فوم 2\\""]',{hasText:'خامات'}).click();
  expect(await page.evaluate(()=>window._bulkCls.f2)).toBe('raw');

  await page.evaluate(()=>{closeModal();catManageModal();});
  await page.getByRole('button',{name:'حذف التصنيف فوم 2"'}).click();
  await expect(page.locator('#toast')).toContainText('تم حذف التصنيف');
  expect(await page.evaluate(()=>findProduct('f2').cat)).toBe('');
  expect(errors).toEqual([]);
});

test('the day-close report with profit and the cash drawer is for the owner and accountant, not the stock keeper',async({page})=>{
  const errors=await openShop(page);
  const access=await page.evaluate(()=>{const out={};for(const role of ['manager','accountant','stockkeeper','cashier']){db.settings.role=role;out[role]=snsViewAccess('zreport');}db.settings.role='manager';return out;});
  expect(access).toEqual({manager:'open',accountant:'open',stockkeeper:'denied',cashier:'denied'});
  await page.evaluate(()=>{db.settings.role='stockkeeper';go('zreport');});
  await expect(page.locator('#toast')).toContainText('حسابك ما عندوش صلاحية');
  expect(await page.evaluate(()=>current)).not.toBe('zreport');
  expect(errors).toEqual([]);
});

test('times on the kitchen ticket, shift and stock movement are Cairo time, not UTC',async({page})=>{
  const errors=await openShop(page,'restaurant');
  const r=await page.evaluate(()=>{
    db.sales=[{id:'k1',no:5,date:'2026-12-19',ts:'2026-12-19T18:05:00.000Z',items:[{productId:'z',name:'شاورما',qty:2,price:15,cost:8}],total:30,payMethod:'cash'},
      {id:'k2',no:6,date:'2026-12-19',ts:Date.parse('2026-12-19T19:40:00.000Z'),items:[{productId:'z',name:'بيتزا',qty:1,price:15,cost:8}],total:15,payMethod:'cash'}];
    printKitchen('k1');printKitchen('k2');
    return {hm:snsLocalHM('2026-12-19T22:30:00.000Z'),day:snsLocalDay('2026-12-19T22:30:00.000Z'),part:dayPart('2026-12-19T14:30:00.000Z'),morning:dayPart('2026-12-19T13:30:00.000Z'),
      night:dayPart('2026-12-19T23:30:00.000Z'),tickets:window.__printed.join('\n')};});
  expect(r.hm).toBe('00:30');
  expect(r.day).toBe('2026-12-20');
  expect(r.part).toBe('مسائي');
  expect(r.morning).toBe('صباحي');
  expect(r.night).toBe('ليلي');
  expect(r.tickets).toContain('20:05');
  expect(r.tickets).toContain('21:40');
  expect(r.tickets).not.toContain('18:05');
  expect(errors).toEqual([]);
});

test('the audit log filters by the local day, and reports open on the first of this month',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{db.audit=[{id:'a1',at:'2026-12-19T23:10:00.000Z',user:'المدير',role:'manager',action:'بعد نص الليل',detail:''},
    {id:'a2',at:'2026-12-19T12:00:00.000Z',user:'المدير',role:'manager',action:'الضهر',detail:''}];
    auditFrom='2026-12-20';auditTo='2026-12-20';go('audit');});
  await expect(page.locator('#content')).toContainText('بعد نص الليل');
  await expect(page.locator('#content')).not.toContainText('الضهر');
  const from=await page.evaluate(()=>{repFrom='';go('reports');return [repFrom,today().slice(0,8)+'01'];});
  expect(from[0]).toBe(from[1]);
  expect(errors).toEqual([]);
});

test('the English screens show the business health card, permission groups and activity name in English',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{db.settings.lang='en';LANG='en';applyLang();
    db.sales=[{id:'s1',no:1,date:today(),ts:new Date().toISOString(),items:[{productId:'z',name:'Zip',qty:2,price:15,cost:8}],total:30,profit:14,payMethod:'cash'}];go('dashboard');});
  const dash=page.locator('#content');
  await expect(dash).toContainText('Business health');
  await expect(dash).toContainText('Tips to improve');
  await expect(dash).not.toContainText('صحة نشاطك');
  await page.evaluate(()=>go('settings'));
  const settings=await page.locator('#content').innerText();
  expect(settings).toContain('Fabric & foam');
  expect(settings).not.toContain('أقمشة وإسفنج');
  expect(settings).toContain('Egypt');
  await page.evaluate(()=>go('reports'));
  await expect(page.locator('#content')).toContainText('Open next week forecast');
  const perms=await page.evaluate(()=>fatPermsEditorHTML());
  for(const label of ['Finance & Invoices','Stock & Products','Admin & System'])expect(perms).toContain(label);
  expect(perms).not.toContain('المالية والفواتير');
  expect(errors).toEqual([]);
});

test('settings fields and permission switches have names a screen reader can say',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>go('settings'));
  await expect(page.getByLabel('اسم المشروع')).toHaveValue('أقمشة النور');
  const unnamed=await page.evaluate(async()=>{await new Promise(r=>requestAnimationFrame(()=>setTimeout(r,30)));
    const bad=[];document.querySelectorAll('#content button,#content input:not([type=hidden]),#content select').forEach(el=>{if(el.offsetParent===null)return;
      const name=el.getAttribute('aria-label')||el.getAttribute('title')||el.getAttribute('placeholder')||(el.labels&&el.labels.length&&el.labels[0].textContent)||(el.tagName==='BUTTON'&&el.textContent);
      if(!String(name||'').replace(/[\s\u200f]/g,''))bad.push(el.id||el.outerHTML.slice(0,80));});return bad;});
  expect(unnamed).toEqual([]);
  const toggle=page.getByRole('switch').first();
  await expect(toggle).toHaveAttribute('aria-label',/.+/);
  const before=await toggle.getAttribute('aria-checked');
  await toggle.click();
  await expect(page.getByRole('switch').first()).toHaveAttribute('aria-checked',before==='true'?'false':'true');
  expect(errors).toEqual([]);
});
