const { test, expect } = require('@playwright/test');
test.use({ serviceWorkers: 'block', timezoneId: 'Africa/Cairo' });

// r123 — بلاغ صاحب محل الأقمشة: الوزن بالكيلو واللون، وخصم المستوى بزرار، وفواتير المخازن التانية. المنطق متختبر في tools/test-shop-fixes-r123.js
async function openShop(page){
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.route(/^https?:\/\/(?!localhost[:/])/,route=>route.abort());
  await page.addInitScript(()=>{localStorage.setItem('fat_mode','online');localStorage.setItem('fat_nav_nudged','1');localStorage.removeItem('snsWeightUnit');});
  await page.route('**/vendor/supabase.min.js',route=>route.fulfill({contentType:'application/javascript',
    body:"window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})}})};"}));
  await page.goto('/index.html');await expect(page.locator('#landing')).toBeVisible();
  await page.evaluate(()=>{hideLanding();hideAuthScreen();migrate();snsSetActivity('upholstery');
    Object.assign(db.settings,{company:'أقمشة النور',role:'manager',cashierMustShift:false,termsAccepted:true,_guideShown:true,activeBranch:'main',vat:0});
    db.branches=[{id:'main',name:'الفرع الرئيسي'},{id:'home',name:'مخزن البيت'}];SUB={plan:'pro',status:'active'};
    db.products=[{id:'zh',name:'الذهبيه وزن',cat:'إسفنج',unit:'كجم',qty:320.5,bq:{main:320.5,home:0},cost:144,price:165,byWeight:true,weightPresets:[250,500,1000]},
      {id:'gl',name:'غرا',unit:'علبة',qty:5000,bq:{main:5000,home:0},cost:45,price:70}];
    db.customers=[{id:'w1',name:'ورشة الأمل',phone:'01100000000',balance:0}];
    db.sales=[{id:'old1',no:1,date:today(),customerId:'w1',customerName:'ورشة الأمل',total:60000,paidAmount:60000,dueAmount:0,payMethod:'cash',items:[],branch:'main'}];
    db.settings.loyTiersCfg={on:true,months:12,tiers:[{key:'bronze',name:'برونزي',min:0,disc:0,mult:1,icon:'🥉',color:'#b45309'},{key:'platinum',name:'بلاتيني',min:50000,disc:5,mult:2,icon:'💎',color:'#7c3aed'}]};
    db.suppliers=[{id:'s1',name:'رافت لبن',phone:'',balance:0}];
    const pur=(id,no,branch,total)=>({id,no,date:today(),supplierId:'s1',supplierName:'رافت لبن',branch,total,paidAmount:total,dueAmount:0,items:[]});
    db.purchases=[pur('p30',30,'main',45305.52),pur('p31',31,'main',109569.71),pur('p32',32,'home',75613.85)];
    _rebuildCustIdx();_rebuildProdIdx();applyBrand();applyLang();go('pos');});
  return errors;
}
const shots=async(page,name,locator)=>{
  for(const [w,theme] of [[390,'light'],[390,'dark'],[1280,'light'],[1280,'dark']]){
    await page.setViewportSize({width:w,height:w===390?844:900});
    await page.evaluate(t=>{document.body.classList.toggle('dark',t==='dark');document.getElementById('toast').className='toast';},theme);await page.waitForTimeout(120);
    await (locator||page).screenshot({path:`review-evidence/r123-${name}-${w}-${theme}.png`});
  }
  await page.evaluate(()=>document.body.classList.remove('dark'));await page.setViewportSize({width:390,height:844});
};
const english=async locator=>(await locator.innerText()).match(/[A-Za-z]{2,}/g)||[];
const big=async locator=>{for(const el of await locator.all()){if(!await el.isVisible())continue;const b=await el.boundingBox();expect(b.height).toBeGreaterThanOrEqual(43.5);}};

test('weight in kilos with a colour, and the tier discount only after pressing its button',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>posTap('zh'));
  await expect(page.locator('#pickWeightUnit')).toHaveValue('kg');
  await page.locator('#pickGrams').fill('12.5');await page.locator('#pickColor').fill('أزرق');
  await expect(page.locator('#pickInfo')).toContainText('12.5كجم');
  expect(await english(page.locator('#modal'))).toEqual([]);
  await big(page.locator('#pickWeightUnit'));
  await shots(page,'weight-kilo-colour',page.locator('#modal'));
  await page.locator('#snsPickerConfirm').click();
  await expect.poll(()=>page.evaluate(()=>cart[0]?.label)).toBe('الذهبيه وزن — لون أزرق (12.5كجم)');
  await page.evaluate(()=>{const s=document.getElementById('posCustomer');s.value='w1';s.dispatchEvent(new Event('change',{bubbles:true}));});
  const tier=page.locator('[data-tier-disc]');await expect(tier).toContainText('طبّق خصم 5%');
  expect(await page.evaluate(()=>posCalc().disc)).toBe(0);
  await big(tier);
  await shots(page,'tier-button',page.locator('#posMemberCard'));
  await tier.click();
  await expect(page.locator('[data-tier-disc]')).toHaveAttribute('data-tier-disc','on');
  expect(await page.evaluate(()=>posCalc().disc)).toBe(103.13);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
  expect(errors).toEqual([]);
});

test('the owner is told about purchase invoices saved to another warehouse and can show them',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>go('purchases'));
  const notice=page.locator('[data-branch-notice]');
  await expect(notice).toContainText('فيه 1 فاتورة مطابقة في «مخزن البيت»');
  await expect(page.locator('#purchasesTbl tbody tr')).toHaveCount(2);
  expect(await english(page.locator('#content'))).toEqual([]);
  await shots(page,'hidden-warehouse',page.locator('#content'));
  await notice.getByRole('button').click();
  await expect(page.locator('#purchasesTbl tbody tr')).toHaveCount(3);
  await expect(page.locator('[data-invoice-branch]')).toHaveCount(3);
  await shots(page,'all-warehouses',page.locator('#content'));
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
  expect(errors).toEqual([]);
});
