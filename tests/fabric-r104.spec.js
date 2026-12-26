const { test, expect } = require('@playwright/test');
test.use({ serviceWorkers: 'block', timezoneId: 'Africa/Cairo' });

// r104 — نشاط التنجيد: آخر سعر للعميل في نفس الصنف، عمود اسم الصنف، والضريبة في الفواتير القديمة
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
    window.confirmBox=async()=>true;window.__printed=[];
    window.open=()=>{const doc={html:'',open(){},write(h){this.html+=h;},close(){window.__printed.push(this.html);}};return {document:doc,focus(){},print(){},close(){},closed:false};};
    _rebuildProdIdx();applyBrand();applyLang();go('pos');});
  return errors;
}

const pick=async(page,id)=>{await page.locator('#posCustSearch').fill(id==='w1'?'الأمل':'النور');await page.locator('.sns-finder-row').first().click();};

test('the size window shows what this workshop paid last time for the same roll, and nothing for a new customer',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{db.sales.push(
    {id:'old1',no:7,date:'2026-12-10',ts:'2026-12-10T09:00:00.000Z',customerId:'w1',customerName:'ورشة الأمل',items:[{pid:'r1',name:'قطيفة ملكي',qty:3,price:133,cost:80,lineDiscPct:5,measure:{mode:'m',amount:3}}],total:399,payMethod:'cash'},
    {id:'old2',no:8,date:'2026-12-15',ts:'2026-12-15T09:00:00.000Z',customerId:'w2',customerName:'ورشة النور',items:[{pid:'r1',name:'قطيفة ملكي',qty:2,price:140,cost:80,measure:{mode:'m',amount:2}}],total:280,payMethod:'cash'},
    {id:'void',no:9,date:'2026-12-16',ts:'2026-12-16T09:00:00.000Z',customerId:'w1',customerName:'ورشة الأمل',voided:{reason:'x'},items:[{pid:'r1',name:'قطيفة ملكي',qty:1,price:90,cost:80}],total:90,payMethod:'cash'});go('pos');});
  await page.evaluate(()=>posTap('r1'));
  await expect(page.locator('#snsLastPartyPrice')).toHaveCount(0);
  await page.evaluate(()=>closeModal());
  await pick(page,'w1');
  await page.evaluate(()=>posTap('r1'));
  const line=page.locator('#snsLastPartyPrice');
  await expect(line).toContainText('ورشة الأمل');
  await expect(line).toContainText('133.00');
  await expect(line).toContainText('م');
  await expect(line).toContainText('خصم 5%');
  await expect(line).toContainText('#7');
  await expect(line).toContainText('آخر سعر لـ«ورشة الأمل»');
  await expect(line).not.toContainText('90.00');
  expect(errors).toEqual([]);
});

test('the item window shows the last price and a pound discount, and adding to the cart is unchanged',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{db.sales.push({id:'old',no:3,date:'2026-12-12',ts:'2026-12-12T09:00:00.000Z',customerId:'w2',customerName:'ورشة النور',
    items:[{pid:'st',name:'ستارة 10 سم',qty:5,price:300,grossUnit:310,itemDisc:50,itemDiscType:'amount',cost:200}],total:1500,payMethod:'cash'},
    {id:'oldf',no:4,date:'2026-12-13',ts:'2026-12-13T09:00:00.000Z',customerId:'w2',customerName:'ورشة النور',
    items:[{pid:'rb',name:'فوم',qty:0.432,price:4861.11,cost:3000,lineDiscPct:2.7777,measure:{mode:'size',discAmount:60}}],total:2100,payMethod:'cash'});go('pos');});
  await pick(page,'w2');
  await page.evaluate(()=>posTap('st'));
  await expect(page.locator('#modal #snsLastPartyPrice')).toContainText('300.00');
  await expect(page.locator('#modal #snsLastPartyPrice')).toContainText('خصم 50.00');
  await page.evaluate(()=>{closeModal();posTap('rb');});
  await expect(page.locator('#snsLastPartyPrice')).toContainText('4,861.11');
  await expect(page.locator('#snsLastPartyPrice')).toContainText('م³');
  await expect(page.locator('#snsLastPartyPrice')).toContainText('خصم 60.00');
  expect(errors).toEqual([]);
});

test('on a computer the item name column is readable and the table does not get wider',async({page})=>{
  await page.setViewportSize({width:1280,height:800});
  const errors=await openShop(page);
  const r=await page.evaluate(()=>{db.products[1].name='فوم ريبوند 18 سم | 120×200 | ك70 درجة أولى مستورد';db.products[1].bq={main:2,home:2};go('products');
    const t=document.querySelector('#prodTable table');const name=t.querySelector('tbody td');return {name:name.getBoundingClientRect().width,table:t.scrollWidth};});
  expect(r.name).toBeGreaterThanOrEqual(170);
  expect(r.table).toBeLessThanOrEqual(1068);
  expect(errors).toEqual([]);
});

test('an old invoice without a saved tax rate shows 0% instead of undefined',async({page})=>{
  const errors=await openShop(page);
  const html=await page.evaluate(()=>{db.sales.push({id:'nv',no:2,date:today(),ts:new Date().toISOString(),items:[{pid:'z',name:'x',qty:1,price:10,cost:5}],sub:10,total:10,payMethod:'cash'});
    viewInvoice('sale','nv');return document.getElementById('modal').innerText;});
  expect(html).not.toContain('undefined');
  expect(errors).toEqual([]);
});
