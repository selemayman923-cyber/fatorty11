const { test, expect } = require('@playwright/test');
test.use({ serviceWorkers: 'block', timezoneId: 'Africa/Cairo' });
// r159 — الملابس: نافذة «مقاسات وألوان» ونافذة «المقاس ده خلص»، موبايل وكمبيوتر، فاتح وغامق. المنطق في tools/test-sizes-r159.js
test('r159: مقاسات وألوان', async ({ page }) => {
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route(/^https?:\/\/(?!localhost[:/])/,r=>r.abort());
  await page.addInitScript(()=>{localStorage.setItem('fat_mode','online');localStorage.setItem('fat_nav_nudged','1');});
  await page.route('**/vendor/supabase.min.js',r=>r.fulfill({contentType:'application/javascript',body:"window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})}})};"}));
  await page.goto('/index.html');await expect(page.locator('#landing')).toBeVisible();
  await page.evaluate(()=>{hideLanding();hideAuthScreen();migrate();snsSetActivity('clothing');
    Object.assign(db.settings,{company:'ملابس النور',role:'manager',cashierMustShift:false,termsAccepted:true,_guideShown:true,activeBranch:'main',vat:0});
    db.branches=[{id:'main',name:'الفرع الرئيسي'}];SUB={plan:'pro',status:'active'};
    db.products=[{id:'tee',name:'تيشيرت قطن',unit:'قطعة',qty:0,bq:{main:0},cost:120,price:250},
      {id:'m',name:'تيشيرت قطن · أبيض · M',family:'تيشيرت قطن',color:'أبيض',size:'M',unit:'قطعة',qty:0,bq:{main:0},cost:120,price:250},
      {id:'l',name:'تيشيرت قطن · أبيض · L',family:'تيشيرت قطن',color:'أبيض',size:'L',unit:'قطعة',qty:3,bq:{main:3},cost:120,price:250}];
    window.confirmBox=async()=>true;_rebuildProdIdx();applyBrand();applyLang();go('products');});
  for(const [w,h] of [[390,844],[1280,900]])for(const theme of ['light','dark']){
    await page.setViewportSize({width:w,height:h});
    await page.evaluate(t=>{document.body.classList.toggle('dark',t==='dark');closeModal();snsSizeGridForm('tee');},theme);await page.waitForTimeout(350);
    await expect(page.locator('#snsSzCount')).toContainText('هيتعمل 4 صنف');
    if(w===390)expect(await page.evaluate(()=>[...document.querySelectorAll('#modal button')].filter(b=>b.getBoundingClientRect().height<43.5).map(b=>b.textContent.trim()))).toEqual([]);
    await page.screenshot({path:`review-evidence/r159-sizes-${w}-${theme}.png`});
    await page.evaluate(()=>{closeModal();go('pos');cart=[];posTap('m');});await page.waitForTimeout(350);
    await expect(page.locator('#modal')).toContainText('المقاس ده خلص');
    await page.screenshot({path:`review-evidence/r159-other-size-${w}-${theme}.png`});
  }
  expect(errors).toEqual([]);
});
