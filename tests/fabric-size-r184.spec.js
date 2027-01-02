const { test, expect } = require('@playwright/test');
test.use({ serviceWorkers: 'block', timezoneId: 'Africa/Cairo' });
// r184: شاشة «قطعة بالمقاس (طول × عرض)» للقماش: المتر لسه الافتراضي، وعرض التوب بيتسأل مرة واحدة بس، والمقاس على الفاتورة والمرتجع بالقطعة.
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

for(const [w,h] of [[390,844],[1366,768]])test('fabric piece by size: picker, saved width, invoice and piece return ('+w+'px)',async({page},info)=>{
  await page.setViewportSize({width:w,height:h});const errors=await openShop(page);
  await page.evaluate(()=>posTap('r1'));
  const mode=page.locator('#up_pick_mode'),add=page.locator('#up_pick_add'),field=id=>page.locator('#up_pick_'+id);
  await expect(mode).toHaveValue('m');await expect(field('roll_width')).toBeHidden();await expect(field('amount')).toBeVisible();
  await mode.selectOption({label:'قطعة بالمقاس (طول × عرض)'});
  for(const id of ['length','width','count','roll_width'])await expect(field(id)).toBeVisible();
  for(const id of ['amount','height','length_unit'])await expect(field(id)).toBeHidden();
  await expect(add).toBeDisabled();
  await field('length').fill('180');await field('width').fill('90');await field('count').fill('2');
  await expect(page.locator('#up_pick_info')).toContainText('عرض التوب');
  await field('roll_width').fill('150');
  await expect(page.locator('#up_pick_info')).toContainText('302.40');await expect(add).toBeEnabled();
  expect(await add.evaluate(e=>e.offsetHeight)).toBeGreaterThanOrEqual(w<900?44:20);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.screenshot({path:info.outputPath('picker.png')});
  await add.click();
  await page.evaluate(()=>posTap('r1'));await expect(mode).toHaveValue('m');
  await mode.selectOption('fabric_size');await expect(field('roll_width')).toBeHidden();
  await page.evaluate(()=>{closeModal();document.getElementById('posCustomer').value='w1';const p=document.getElementById('posPay');p.value='credit';p.dispatchEvent(new Event('change',{bubbles:true}));posCheckout();});
  await expect.poll(()=>page.evaluate(()=>db.sales.length)).toBe(1);
  await page.evaluate(()=>viewInvoice('sale',db.sales[0].id));
  await expect(page.locator('#modal')).toContainText('180 × 90 سم');await expect(page.locator('#modal')).toContainText('2 قطعة');
  await page.screenshot({path:info.outputPath('invoice.png')});
  await page.evaluate(()=>returnForm('sale',db.sales[0].id));
  const ret=page.locator('#modal .inv-items input[type=number]');await expect(ret).toHaveAttribute('max','2');await ret.fill('1');
  await expect(page.locator('#retTotals')).toContainText('151.20');
  await page.screenshot({path:info.outputPath('return.png')});
  expect(errors).toEqual([]);
});
