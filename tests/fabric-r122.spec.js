const { test, expect } = require('@playwright/test');
test.use({ serviceWorkers: 'block', timezoneId: 'Africa/Cairo' });

// r122 — تنبيهات الأتواب وطلبية المورد وإعدادات القماش للمالك (قراءة بس). المنطق متختبر في tools/test-fabric-ops-r122.js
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

const shots=async(page,name,locator)=>{
  for(const [w,theme] of [[390,'light'],[390,'dark'],[1280,'light'],[1280,'dark']]){
    await page.setViewportSize({width:w,height:w===390?844:900});
    await page.evaluate(t=>{document.body.classList.toggle('dark',t==='dark');document.getElementById('toast').className='toast';},theme);await page.waitForTimeout(120);
    await (locator||page).screenshot({path:`review-evidence/r122-${name}-${w}-${theme}.png`});
  }
  await page.evaluate(()=>document.body.classList.remove('dark'));await page.setViewportSize({width:390,height:844});
};
const english=async locator=>(await locator.innerText()).match(/[A-Za-z]{2,}/g)||[];



test('the owner sees rolls running low with a suggested order, idle rolls, and edits the fabric settings',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{const d=today(),ago=n=>{const x=new Date(d+'T00:00:00Z');x.setUTCDate(x.getUTCDate()-n);return x.toISOString().slice(0,10);};
    db.products.push({id:'k1',name:'كتان',cat:'أقمشة',unit:'متر',qty:6,bq:{main:6},cost:60,price:110,upholstery:{kind:'fabric',family:'كتان',roll:'K-1',color:'رملي'}},
      {id:'k2',name:'شانيل',cat:'أقمشة',unit:'متر',qty:22,bq:{main:22},cost:90,price:160,upholstery:{kind:'fabric',family:'شانيل',roll:'S-4',color:'رمادي'}});
    db.stockMoves=[{id:'s1',pid:'k2',type:'in',qty:22,date:ago(50)},{id:'s2',pid:'k1',type:'in',qty:6,date:ago(2)},{id:'s3',pid:'r1',type:'in',qty:60,date:ago(1)}];_rebuildProdIdx();go('products');});
  const open=page.locator('[data-fabric-alerts-open]');await expect(open).toContainText('(2)');await open.click();
  const box=page.locator('[data-fabric-alerts]');await expect(box).toContainText('كتان · رملي');await expect(box).toContainText('اطلب 14 م');await expect(box).toContainText('S-4');
  expect(await english(page.locator('#modal'))).toEqual([]);
  await shots(page,'fabric-alerts',page.locator('#modal'));
  await page.getByRole('button',{name:/إعدادات القماش/}).click();
  await page.locator('[data-fabric-settings] [name=lowAt]').fill('5');
  expect(await english(page.locator('#modal'))).toEqual([]);
  await shots(page,'fabric-settings',page.locator('#modal'));
  await page.locator('#modal').getByRole('button',{name:'حفظ',exact:true}).click();
  await expect(page.locator('[data-fabric-alerts]')).not.toContainText('كتان · رملي');
  expect(await page.evaluate(()=>db.settings.fabricLowAt)).toBe(5);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
  expect(errors).toEqual([]);
});
