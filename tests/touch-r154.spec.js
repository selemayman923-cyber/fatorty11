const { test, expect } = require('@playwright/test');
test.use({ serviceWorkers: 'block', timezoneId: 'Africa/Cairo' });
// r154 — لفة النوافذ على بيانات التقوى: على الموبايل زرار الإغلاق «×» وزراير btn-sm جوه النوافذ كانت 32 بكسل،
// وتاريخ الفاتورة كان مكتوب من غير حماية اتجاه، واختيار «IMEI» كان ظاهر في محل أقمشة. وكمان جداول الأصناف والعملاء على الموبايل.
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
    db.products=[{id:'fm',name:'فوم أصفر 4 سم',unit:'لوح',qty:50,bq:{main:40,home:10},cost:130,price:150,cat:'إسفنج'},{id:'qt',name:'قطيفة بيج',unit:'متر',qty:80,bq:{main:80},cost:80,price:140,cat:'أقمشة'}];
    db.customers=[{id:'w',name:'ورشة الأمل',phone:'01100000000',balance:900}];db.suppliers=[{id:'s',name:'مصنع المحلة',phone:'01200000000',balance:3000}];
    window.confirmBox=async()=>true;_rebuildCustIdx();_rebuildProdIdx();applyBrand();applyLang();go('dashboard');});
  return errors;
}
const tooSmall=(page,root)=>page.evaluate(root=>{const box=document.querySelector(root);const out=[];
  for(const el of box.querySelectorAll('button,a.btn,.btn,select')){const r=el.getBoundingClientRect();if(!r.width||!r.height||getComputedStyle(el).visibility==='hidden')continue;
    if(r.height<43.5||(el.matches('.modal-h .x')&&r.width<43.5))out.push((el.textContent||el.getAttribute('aria-label')||el.tagName).trim().slice(0,24)+':'+Math.round(r.width)+'x'+Math.round(r.height));}
  return out;},root);

test('r154: النوافذ على الموبايل: زرار الإغلاق وكل الزراير 44 بكسل، والتاريخ محمي، ومفيش IMEI في الأقمشة', async ({ page }) => {
  await page.setViewportSize({width:390,height:844});const errors=await openShop(page);
  for(const [name,code] of [['صنف جديد','productForm()'],['صنف قماش','productForm("qt")'],['فاتورة بيع','invoiceForm("sale")'],['فاتورة شراء','invoiceForm("purchase")'],
    ['تحويل','fatTransferModal("fm")'],['جرد','stockCountForm()'],['عميل','partyForm("customer")'],['شيك','snsChequeForm("in")']]){
    await page.evaluate(code=>{try{closeModal();}catch(_){}eval(code);},code);await expect(page.locator('#modal')).toBeVisible();await page.waitForTimeout(150);
    for(const theme of ['light','dark']){await page.evaluate(t=>document.body.classList.toggle('dark',t==='dark'),theme);
      expect(await tooSmall(page,'#modal'),name+' '+theme).toEqual([]);}
    await page.evaluate(()=>document.body.classList.remove('dark'));
    if(name==='صنف جديد'){await page.screenshot({path:'review-evidence/r154-product-390.png'});expect(await page.locator('#f_trackserial').count(),'IMEI في محل أقمشة').toBe(0);}
    if(name==='فاتورة بيع'){const hint=await page.evaluate(()=>{const i=document.getElementById('inv_date');if(!i)return null;i.value='2026-12-01';i.dispatchEvent(new Event('input',{bubbles:true}));i.dispatchEvent(new Event('change',{bubbles:true}));
        const h=[...document.querySelectorAll('#modal .hint,#modal small,#modal p')].find(x=>/سنة-شهر-يوم/.test(x.textContent));return h?{html:h.innerHTML,text:h.textContent}:null;});
      expect(hint,'تلميح التاريخ').not.toBeNull();expect(hint.html,'التاريخ لازم يبقى في bdi').toMatch(/<bdi>2026-12-01<\/bdi>/);
      await page.screenshot({path:'review-evidence/r154-invoice-390.png'});}
  }
  // على الكمبيوتر الشكل مايتغيّرش: زرار الإغلاق يفضل صغير
  await page.setViewportSize({width:1280,height:900});await page.evaluate(()=>{closeModal();productForm();});
  expect(await page.evaluate(()=>Math.round(document.querySelector('#modal .modal-h .x').getBoundingClientRect().height))).toBeLessThan(40);
  // أي نشاط تاني لسه بيشوف تتبع IMEI
  await page.evaluate(()=>{closeModal();snsSetActivity('other');productForm();});await expect(page.locator('#f_trackserial')).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('r154: جداول الأصناف والعملاء والموردين على الموبايل: كل زرار 44 بكسل', async ({ page }) => {
  await page.setViewportSize({width:390,height:844});const errors=await openShop(page);
  for(const view of ['products','customers','suppliers','branchStock']){
    for(const theme of ['light','dark']){await page.evaluate(([v,t])=>{document.body.classList.toggle('dark',t==='dark');go(v);},[view,theme]);await page.waitForTimeout(200);
      expect(await tooSmall(page,'main,#main,#view,.view,#app'),view+' '+theme).toEqual([]);}
    await page.screenshot({path:`review-evidence/r154-${view}-390.png`});
  }
  expect(errors).toEqual([]);
});
