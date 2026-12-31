const { test, expect } = require('@playwright/test');
test.use({ serviceWorkers: 'block', timezoneId: 'Africa/Cairo' });

// r180 — «الإيرادات الشهرية» في التقارير: يوم 31 ديسمبر كان بيطلع «ديسمبر» مرتين و«أكتوبر» مرتين ومفيش نوفمبر ولا سبتمبر
// (setMonth على يوم 31 بيعدّي للشهر اللي بعده). لازم 6 شهور مختلفة ورا بعض، وإيراد كل شهر في شهره بس.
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








const fill=()=>{
  db.products=[
   {id:'r1',name:'قطيفة ملكي',cat:'أقمشة',unit:'متر',qty:60,bq:{main:60,home:0},cost:80,price:140,upholstery:{kind:'fabric',roll:'T-7',color:'كحلي'}},
   {id:'r2',name:'شانيل تركي',cat:'أقمشة',unit:'متر',qty:4,bq:{main:4,home:0},cost:120,price:190,upholstery:{kind:'fabric',roll:'T-12',color:'بيج'}},
   {id:'r3',name:'كتان مصري سادة',cat:'أقمشة',unit:'متر',qty:35,bq:{main:20,home:15},cost:60,price:95,upholstery:{kind:'fabric',roll:'T-3',color:'رمادي'}},
   {id:'f1',name:'فوم ريبوند ك70',cat:'إسفنج',qty:3,bq:{main:3,home:0},price:5000,cost:3000,upholstery:{kind:'foam',density:70}},
   {id:'f2',name:'فوم سوبر ك30',cat:'إسفنج',qty:5,bq:{main:2,home:3},price:3200,cost:2100,upholstery:{kind:'foam',density:30}},
   {id:'half',name:'نص لوح فوم 18 سم',cat:'إسفنج',unit:'لوح',qty:4,bq:{main:0,home:4},price:800,cost:500},
   {id:'st',name:'ستارة 10 سم',cat:'إكسسوارات',unit:'قطعة',qty:300,bq:{main:300,home:0},cost:200,price:310,packSize:50,variants:['أبيض','بيج']},
   {id:'pl',name:'مخدة فايبر',cat:'مخدات',unit:'قطعة',qty:20,bq:{main:20,home:0},cost:50,price:90,upholstery:{kind:'pillow'}},
   {id:'gl',name:'غرا تنجيد 1 كيلو',cat:'إكسسوارات',unit:'قطعة',qty:40,bq:{main:40,home:0},cost:45,price:70},
   {id:'zp',name:'سوستة 60 سم',cat:'إكسسوارات',unit:'قطعة',qty:200,bq:{main:200,home:0},cost:3,price:6},
   {id:'nl',name:'مسامير تنجيد علبة',cat:'إكسسوارات',unit:'قطعة',qty:80,bq:{main:80,home:0},cost:20,price:35}];
  _rebuildProdIdx();go('pos');};
const tap=async(page,re)=>page.evaluate(src=>{const r=new RegExp(src);[...document.querySelectorAll('#posGrid .pos-card')].find(x=>r.test(x.textContent)).click();},re);

for(const day of ['2026-12-31T10:00:00','2027-03-30T10:00:00','2027-01-01T00:30:00']){
  test(`monthly revenue chart shows 6 distinct months in order on ${day.slice(0,10)}`,async({page})=>{
    await page.clock.install({time:new Date(day+'+02:00')});
    await page.setViewportSize({width:1366,height:800});
    const errors=await openShop(page);
    // الشهور المتوقعة محسوبة هنا من التاريخ نفسه، مش من كود البرنامج
    const [Y,M]=day.slice(0,7).split('-').map(Number);const expected=[];
    for(let i=5;i>=0;i--){let y=Y,m=M-i;while(m<1){m+=12;y--;}expected.push(y+'-'+String(m).padStart(2,'0'));}
    const r=await page.evaluate(months=>{
      db.sales.push({id:'r180-a',date:months[4]+'-15',total:1000,items:[],paid:1000,method:'cash'});
      go('reports');
      const panel=[...document.querySelectorAll('.panel')].find(p=>/الإيرادات الشهرية/.test(p.querySelector('h3')?.textContent||''));
      return {months,labels:[...panel.querySelectorAll('.bar-col .bl')].map(e=>e.textContent),today:today()};},expected);
    const names=['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
    expect(r.today.slice(0,7)).toBe(expected[5]);
    expect(r.labels).toEqual(expected.map(m=>names[+m.slice(5,7)-1]));
    expect(page.evaluate(()=>typeof snsMonthKeyBack)).resolves.toBe('function');
    expect(await page.evaluate(()=>{const o=[];for(let i=5;i>=0;i--)o.push(snsMonthKeyBack(i));return o;})).toEqual(expected);
    expect(errors).toEqual([]);
  });
}

// مستويات الولاء: «آخر شهر» يوم 31 مارس لازم يبدأ من 28 فبراير — كان بيبدأ من 3 مارس ويسقط مشتريات آخر فبراير
test('loyalty spend over the last month on 31 March includes a purchase on 28 February',async({page})=>{
  await page.clock.install({time:new Date('2027-03-31T10:00:00+02:00')});
  await page.setViewportSize({width:1366,height:800});
  const errors=await openShop(page);
  const r=await page.evaluate(()=>{
    db.customers.push({id:'c-loy',name:'عميل ولاء',balance:0});
    db.sales.push({id:'s-loy-1',customerId:'c-loy',date:'2027-02-28',total:700,paidAmount:700,items:[]});
    db.sales.push({id:'s-loy-2',customerId:'c-loy',date:'2027-02-27',total:50,paidAmount:50,items:[]});
    return {spend:window.fatCustSpend('c-loy',1),cutoff:snsDateMonthsBack(1),today:today()};});
  expect(r.today).toBe('2027-03-31');
  expect(r.cutoff).toBe('2027-02-28');
  expect(r.spend).toBe(700);
  expect(errors).toEqual([]);
});
