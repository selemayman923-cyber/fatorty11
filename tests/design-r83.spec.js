const { test, expect } = require('@playwright/test');
test.use({ serviceWorkers: 'block' });

async function boot(page){
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.route(/^https?:\/\/(?!localhost[:/])/,route=>route.abort());
  await page.addInitScript(()=>{localStorage.setItem('fat_mode','online');localStorage.setItem('fat_nav_nudged','1');});
  await page.route('**/vendor/supabase.min.js',route=>route.fulfill({contentType:'application/javascript',
    body:"window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})}})};"}));
  await page.goto('/index.html');await expect(page.locator('#landing')).toBeVisible();
  await page.evaluate(()=>{hideLanding();hideAuthScreen();migrate();snsSetActivity('upholstery');
    Object.assign(db.settings,{company:'أقمشة',role:'manager',cashierMustShift:false,termsAccepted:true,_guideShown:true,activeBranch:'main',vat:0});
    db.branches=[{id:'main',name:'المحل'},{id:'home',name:'مخزن البيت'}];SUB={plan:'pro',status:'active'};
    const P=(id,name,color,qty,bq)=>({id,name,cat:'أقمشة',qty,bq,price:140,cost:80,min:5,unit:'متر',upholstery:{kind:'fabric',roll:id.toUpperCase(),color}});
    db.products=[P('a','قطيفة','كحلي',20,{main:20}),P('b','كتان','رمادي',22,{home:22}),P('c','جلد','بني',0,{main:0,home:0})];
    db.customers=[{id:'c1',name:'ورشة الأمل',balance:500}];
    _rebuildProdIdx();applyBrand();applyLang();});
  return errors;
}

test('the calm layer stays the last style, uses the bundled font and keeps the header tools',async({page})=>{
  const errors=await boot(page);
  for(const view of ['pos','products','dashboard']){
    await page.evaluate(v=>go(v),view);
    // r178: طبقة SNS PRO بقت الأخيرة، وطبقة r83 لازم تفضل موجودة قبلها على طول
    expect(await page.evaluate(()=>{const ids=[...document.head.querySelectorAll('style')].map(s=>s.id);return [document.head.lastElementChild.id,ids.indexOf('snsR83Design')<ids.indexOf('snsProDesign')&&ids.includes('snsR83Design')];})).toEqual(['snsProDesign',true]);
  }
  await expect(page.locator('#snsWarehouseManager')).toBeVisible();
  // r145: the program is Arabic only, so the language button is hidden in Arabic (it shows «ع» for someone in English)
  await expect(page.locator('#langBtn')).toBeHidden();
  expect(await page.evaluate(()=>getComputedStyle(document.body).fontFamily)).toContain('SNS Plex');
  expect(await page.evaluate(async()=>{await document.fonts.ready;return document.fonts.check("16px 'SNS Plex'",'قطيفة');})).toBe(true);
  expect(await page.locator('#nav a[data-view="pos"].sns-line-icon').count()).toBe(1);
  expect(errors).toEqual([]);
});

test('POS cards show the fabric colour, the price per metre and one clear availability line',async({page})=>{
  const errors=await boot(page);
  await page.evaluate(()=>go('pos'));
  const card=page.locator('.pos-card[data-pid="a"]');
  await expect(card.locator('.sns-sw')).toHaveCount(1);
  await expect(card.locator('.pr')).toContainText('/ متر');
  await expect(card.locator('.sns-pos-availability.sns-av-ok')).toContainText('20');
  await expect(card.locator('.sns-pos-stock-text')).toBeHidden();
  await expect(page.locator('.pos-card[data-pid="b"]')).toHaveClass(/sns-elsewhere/);
  await expect(page.locator('.pos-card[data-pid="b"] .sns-pos-availability')).toContainText('مخزن البيت');
  expect(errors).toEqual([]);
});

test('the owner dashboard leads with numbers and a needs-attention list that opens the right action',async({page})=>{
  const errors=await boot(page);
  await page.evaluate(()=>go('dashboard'));
  const ws=page.locator('#content .sns-dashboard-workspace');
  await expect(ws.locator('.sns-setup-bar')).toBeVisible();
  // r178: كروت الأرقام بقت أول حاجة في اللوحة (sns-pro-kpis) والقديمة متخبية تحتها
  await expect(ws.locator('.sns-pro-kpis .sns-kpi').first()).toBeVisible();
  const attention=ws.locator('.sns-attention');
  await expect(attention).toContainText('جلد · C / بني نفد في كل المخازن');
  await expect(attention).toContainText('كتان · B / رمادي: 22 متر في مخزن البيت');
  await expect(attention).toContainText('ورشة الأمل عليه');
  await attention.locator('.sns-att-row',{hasText:'كتان'}).getByRole('button',{name:'حوّل'}).click();
  await expect(page.locator('#modal')).toBeVisible();
  await page.evaluate(()=>{closeModal();go('dashboard');});
  await expect(page.locator('.sns-setup-bar')).toHaveCount(1);
  await expect(page.locator('.sns-attention')).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('on a phone the header tools scroll in one row instead of stacking',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  const errors=await boot(page);
  await page.evaluate(()=>go('products'));
  const rows=await page.evaluate(()=>new Set([...document.querySelectorAll('#topActions > *')].filter(e=>e.offsetParent).map(e=>Math.round(e.getBoundingClientRect().top))).size);
  expect(rows).toBe(1);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  expect(errors).toEqual([]);
});
