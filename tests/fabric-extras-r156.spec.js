const { test, expect } = require('@playwright/test');
test.use({ serviceWorkers: 'block', timezoneId: 'Africa/Cairo' });
// r156 — الإضافات الأربعة للأقمشة: الشكل على الموبايل والكمبيوتر، فاتح وغامق، وكل زرار 44 بكسل على الموبايل. المنطق في tools/test-fabric-extras-r156.js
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
    db.products=[{id:'qt',name:'قطيفة بيج',unit:'متر',qty:60,bq:{main:60},cost:80,price:140},{id:'r7',name:'كتان رمادي',unit:'متر',qty:33,bq:{main:33},cost:60,price:110,upholstery:{kind:'fabric',roll:'R-7'}},
      {id:'fm',name:'فوم أصفر 4 سم',unit:'لوح',qty:4,bq:{main:4},cost:130,price:150,min:5}];
    db.customers=[{id:'w',name:'ورشة الأمل',phone:'01100000000',balance:900,prices:{qt:120}}];
    db.sales=[{id:'s1',no:7,date:today(),customerId:'w',customerName:'ورشة الأمل',total:220,paidAmount:220,dueAmount:0,payMethod:'cash',branch:'main',items:[{pid:'r7',name:'كتان رمادي',qty:2,price:110,cost:60}]}];
    db.stockMoves=[{id:'m1',date:today(),pid:'r7',name:'كتان رمادي',delta:35,kind:'opening',balance:35,note:'رصيد افتتاحي'},{id:'m2',date:today(),pid:'r7',name:'كتان رمادي',delta:-2,kind:'out',balance:33,note:'بيع #7',ref:'s1'}];
    window.confirmBox=async()=>true;_rebuildCustIdx();_rebuildProdIdx();applyBrand();applyLang();go('pos');});
  return errors;
}
const small=(page,root)=>page.evaluate(root=>{const out=[];for(const el of document.querySelectorAll(root+' button,'+root+' .btn')){const r=el.getBoundingClientRect();if(r.width&&r.height&&r.height<43.5)out.push(el.textContent.trim().slice(0,20)+':'+Math.round(r.height));}return out;},root);
test('r156: سعر الورشة، سجل التوب، شريط النواقص — على الموبايل والكمبيوتر', async ({ page }) => {
  const errors=await openShop(page);
  for(const [w,h] of [[390,844],[1280,900]])for(const theme of ['light','dark']){
    await page.setViewportSize({width:w,height:h});await page.evaluate(t=>{document.body.classList.toggle('dark',t==='dark');closeModal();go('pos');},theme);
    await expect(page.locator('#snsLowStrip button')).toContainText('1 صنف قرب يخلص');
    if(w===390)expect(await small(page,'#snsLowStrip')).toEqual([]);
    await page.screenshot({path:`review-evidence/r156-pos-strip-${w}-${theme}.png`});
    for(const [name,code] of [['prices','snsCustomerPricesForm("w")'],['roll','snsRollLog("r7")'],['low','snsLowStockModal()']]){
      await page.evaluate(code=>{closeModal();eval(code);},code);await expect(page.locator('#modal')).toBeVisible();await page.waitForTimeout(350);
      if(w===390)expect(await small(page,'#modal'),name+' '+theme).toEqual([]);
      expect(await page.evaluate(()=>/undefined|NaN/.test(document.getElementById('modal').textContent))).toBe(false);
      if(name==='roll')expect(await page.evaluate(()=>[...document.querySelectorAll('#modal tbody bdi[dir=ltr]')].map(b=>b.textContent))).toEqual(['-2','+35']);
      await page.screenshot({path:`review-evidence/r156-${name}-${w}-${theme}.png`});
    }
  }
  await page.evaluate(()=>{closeModal();document.body.classList.remove('dark');});
  expect(errors).toEqual([]);
});
