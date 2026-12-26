const { test, expect } = require('@playwright/test');
test.use({ serviceWorkers: 'block' });

async function openShop(page){
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.route(/^https?:\/\/(?!localhost[:/])/,route=>route.abort());
  await page.addInitScript(()=>{localStorage.setItem('fat_mode','online');localStorage.setItem('fat_nav_nudged','1');});
  await page.route('**/vendor/supabase.min.js',route=>route.fulfill({contentType:'application/javascript',
    body:"window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})}})};"}));
  await page.goto('/index.html');await expect(page.locator('#landing')).toBeVisible();
  await page.evaluate(()=>{hideLanding();hideAuthScreen();migrate();snsSetActivity('upholstery');
    Object.assign(db.settings,{company:'أقمشة',role:'manager',cashierMustShift:false,termsAccepted:true,_guideShown:true,activeBranch:'main',vat:0});
    db.branches=[{id:'main',name:'المحل'},{id:'home',name:'مخزن البيت'}];SUB={plan:'pro',status:'active'};
    db.banks=[{id:'vf',name:'فودافون كاش',accountType:'wallet',opening:0}];
    db.suppliers=[{id:'s1',name:'مصنع المحلة',balance:0}];db.customers=[{id:'c1',name:'ورشة الأمل',phone:'01100000000',balance:0}];
    const P=(id,name,color,roll)=>({id,name,cat:'أقمشة',qty:30,min:5,bq:{main:10,home:20},price:140,cost:80,unit:'متر',upholstery:{kind:'fabric',roll,color,widthCm:140}});
    db.products=[P('a','قطيفة','كحلي','T-0001'),P('b','قطيفة','بيج','T-0002'),P('c','شانيليا','بيج','T-0003')];
    window.confirmBox=async()=>true;_rebuildProdIdx();applyBrand();applyLang();go('pos');});
  return errors;
}


test('a long fabric name on the 50 mm label keeps the roll number and colour visible',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{findProduct('c').name='شانيليا تركي مقاوم للبقع والمياه';findProduct('c').sku='T-0003';});
  const label=page.waitForEvent('popup');
  await page.evaluate(()=>printBarcode('c'));
  const popup=await label;
  const name=popup.locator('.nm');
  await expect(name).toHaveText('T-0003 / بيج · شانيليا تركي مقاوم للبقع والمياه');
  // السطر بيتقص من آخره، فأول الكلام (رقم التوب واللون) لازم يبقى ظاهر جوه عرض الملصق
  const fits=await name.evaluate(el=>{const range=document.createRange();range.setStart(el.firstChild,0);range.setEnd(el.firstChild,12);
    const box=el.getBoundingClientRect(),first=range.getBoundingClientRect();return first.left>=box.left-1&&first.right<=box.right+1;});
  expect(fits).toBe(true);
  expect(errors).toEqual([]);
});

test('an invoice renumbered after an out-of-sync sale shows the number printed on the device',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{db.sales.push({id:'x1',no:7,offlineNo:3,date:today(),branch:'main',customerId:'',items:[{pid:'a',name:'قطيفة · T-0001 / كحلي — 100 سم',qty:1,price:140,cost:80,measure:{mode:'fabric_cm',amount:100}}],
    sub:140,disc:0,vat:0,total:140,paidAmount:140,dueAmount:0,payMethod:'cash'});go('sales');viewInvoice('sale','x1');});
  await expect(page.locator('#modal .sns-offline-no')).toContainText('#3');
  expect(errors).toEqual([]);
});
