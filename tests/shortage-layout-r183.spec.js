const { test, expect } = require('@playwright/test');
test.use({ serviceWorkers: 'block', timezoneId: 'Africa/Cairo' });
// r183 (التقوى 2/1 «كيس فايبر… عايز يعمل طلب انه يحولهم بيقول مش نافع»): صندوق النقص كان flex
// فاختيار «مخزن البيت» وزرار «اطلب من المخزن» اتزنقوا في عمود رفيع على جنب. لازم يبقوا تحت النص بعرض الصندوق.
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

for(const [w,h] of [[390,844],[1366,768]])test('shortage box: warehouse choice and request button sit under the text, full width ('+w+'px)',async({page})=>{
  await page.setViewportSize({width:w,height:h});await openShop(page);
  await page.evaluate(()=>{db.products.push({id:'kf',name:'كيس فيبر 800 جرام',unit:'قطعة',itemType:'simple',qty:109,bq:{main:20,home:89},cost:10,price:15});_rebuildProdIdx();
    go('pos');cart=[{lid:uid(),pid:'kf',qty:21}];renderCart();
    const t=document.getElementById('snsPosStock');const issue={product:findProduct('kf'),branch:'main',qty:21,available:20};
    t.hidden=false;t.textContent='كيس فيبر 800 جرام · الفرع الرئيسي · المطلوب 21 قطعة · المتاح 20 قطعة · الناقص 1 قطعة';
    const c=document.createElement('div');t.append(c);window.snsWarehouseRequestsAvailable=()=>true;snsShowShortageWarehouseChoices(c,issue,new Map([['home',89]]));});
  const m=await page.locator('#snsPosStock').evaluate(e=>{const b=e.getBoundingClientRect(),c=e.querySelector('div').getBoundingClientRect(),btn=e.querySelector('button').getBoundingClientRect();
    return {boxW:b.width,divW:c.width,divTop:c.top,boxTop:b.top,btnH:btn.height,btnW:btn.width};});
  expect(m.divW).toBeGreaterThan(m.boxW*0.8);
  expect(m.divTop).toBeGreaterThan(m.boxTop+20);
  if(w<900)expect(m.btnH).toBeGreaterThanOrEqual(44);
  await expect(page.locator('#snsPosStock button',{hasText:'اطلب من المخزن'})).toBeVisible();
  await page.evaluate(()=>{document.getElementById('snsPosStock').hidden=true;});
  await expect(page.locator('#snsPosStock')).toBeHidden();
});
