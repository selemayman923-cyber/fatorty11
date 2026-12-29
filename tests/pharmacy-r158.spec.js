const { test, expect } = require('@playwright/test');
test.use({ serviceWorkers: 'block', timezoneId: 'Africa/Cairo' });
// r158 — الصيدلية: زرار «+علبة» في سطر الفاتورة ونافذة البدائل، على الموبايل والكمبيوتر، فاتح وغامق. المنطق في tools/test-pharmacy-r158.js
test('r158: +علبة والبدائل', async ({ page }) => {
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route(/^https?:\/\/(?!localhost[:/])/,r=>r.abort());
  await page.addInitScript(()=>{localStorage.setItem('fat_mode','online');localStorage.setItem('fat_nav_nudged','1');});
  await page.route('**/vendor/supabase.min.js',r=>r.fulfill({contentType:'application/javascript',body:"window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})}})};"}));
  await page.goto('/index.html');await expect(page.locator('#landing')).toBeVisible();
  await page.evaluate(()=>{hideLanding();hideAuthScreen();migrate();snsSetActivity('pharmacy');
    Object.assign(db.settings,{company:'صيدلية النور',role:'manager',cashierMustShift:false,termsAccepted:true,_guideShown:true,activeBranch:'main',vat:0});
    db.branches=[{id:'main',name:'الفرع الرئيسي'}];SUB={plan:'pro',status:'active'};
    db.products=[{id:'pan',name:'بنادول إكسترا',unit:'شريط',unitFactor:3,buyUnit:'علبة',qty:30,bq:{main:30},cost:10,price:15},
      {id:'cet',name:'سيتال 500',unit:'علبة',qty:0,bq:{main:0},cost:12,price:18,generic:'باراسيتامول 500'},{id:'abi',name:'أبيمول 500',unit:'علبة',qty:7,bq:{main:7},cost:9,price:14,generic:'باراسيتامول 500'}];
    window.confirmBox=async()=>true;_rebuildProdIdx();applyBrand();applyLang();go('pos');});
  for(const [w,h] of [[390,844],[1280,900]])for(const theme of ['light','dark']){
    await page.setViewportSize({width:w,height:h});
    await page.evaluate(t=>{document.body.classList.toggle('dark',t==='dark');closeModal();go('pos');cart=[];posTap('pan');renderCart();},theme);
    const btn=page.locator('.sns-pack-btn').first();await expect(btn).toBeVisible();await expect(btn).toHaveText('+علبة');
    const box=await btn.boundingBox();expect(box.height).toBeGreaterThanOrEqual(w===390?30:24);
    await page.screenshot({path:`review-evidence/r158-pack-${w}-${theme}.png`});
    await page.evaluate(()=>posTap('cet'));await expect(page.locator('#modal')).toContainText('بدائل');await page.waitForTimeout(350);
    if(w===390)expect(await page.evaluate(()=>[...document.querySelectorAll('#modal button')].filter(b=>b.getBoundingClientRect().height<43.5).map(b=>b.textContent.trim()))).toEqual([]);
    await page.screenshot({path:`review-evidence/r158-alternatives-${w}-${theme}.png`});
  }
  expect(errors).toEqual([]);
});
