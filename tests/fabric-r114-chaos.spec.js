const { test, expect } = require('@playwright/test');
const { install } = require('./support/fabric-invariants');
test.use({ serviceWorkers: 'block', timezoneId: 'Africa/Cairo' });

// r114 — الفوضى المنظمة: عمليات عشوائية ببذرة ثابتة، والثوابت بعد كل عملية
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










const SEEDS=(process.env.CHAOS_SEEDS||'11,23,37,41,59').split(',').map(Number);
const OPS=+process.env.CHAOS_OPS||300;
const { rng, setup, plan } = require('./support/fabric-chaos');

for(const seed of SEEDS)test(`chaos seed ${seed}: ${OPS} random shop operations keep every invariant`,async({page})=>{
  test.setTimeout(600000);
  const errors=await openShop(page);
  await page.evaluate(setup);
  await install(page);
  expect(await page.evaluate(()=>__inv())).toEqual([]);
  const r=rng(seed),log=[],tally={};
  for(let i=0;i<OPS;i++){
    const [op,args]=plan(r,i);
    const result=await page.evaluate(async([op,args])=>{const t=document.getElementById('toast');if(t)t.textContent='';
      let out;try{out=await __ops[op](args);}catch(e){out='THROW '+e.message;}
      if(String(out).startsWith('rejected')){const info=document.getElementById('up_pick_info')?.innerText||'';out+=' «'+((document.getElementById('toast')?.innerText||'')+' '+info).replace(/\s+/g,' ').trim().slice(0,110)+'»';}
      return out;},[op,args]);
    log.push(`${i}:${op} ${JSON.stringify(args)} → ${result}`);
    const key=op+':'+String(result).split(' ')[0];tally[key]=(tally[key]||0)+1;
    const bad=await page.evaluate(()=>__inv());
    const fail=bad.length||String(result).startsWith('THROW')||result==='OVERSOLD'||String(result).includes('error');
    if(fail)throw new Error(`seed ${seed} op ${i} failed: ${JSON.stringify(bad)}\nlast ops:\n${log.slice(-5).join('\n')}`);
    if(errors.length)throw new Error(`seed ${seed} op ${i} page error: ${errors.join(' | ')}\nlast ops:\n${log.slice(-5).join('\n')}`);
  }
  console.log(`CHAOS seed ${seed}`,JSON.stringify(tally));
  if(process.env.CHAOS_LOG)console.log(log.filter(l=>l.includes('rejected')).join('\n'));
  const sold=Object.entries(tally).filter(([k])=>k.startsWith('sale:sold')).reduce((s,[,v])=>s+v,0);
  expect(sold).toBeGreaterThan(OPS*0.2);
});

test('the invariants are not blind: each planted bug is caught',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(setup);
  await install(page);
  const planted=await page.evaluate(()=>{const snap=JSON.stringify(db);const out={};
    const reset=()=>{db=JSON.parse(snap);_rebuildProdIdx();_rebuildCustIdx();};
    const tries={
      'stock without a movement':()=>{const p=findProduct('r1');p.bq.main-=1;p.qty-=1;},
      'warehouses not adding up':()=>{findProduct('gl').bq.home+=3;},
      'negative warehouse':()=>{const p=findProduct('r2');p.bq.main=-1;p.bq.home=13;},
      'workshop balance off its statement':()=>{findCustomer('w1').balance+=10;},
      'supplier balance off its statement':()=>{db.suppliers[0].balance=55;},
      'invoice due above its total':()=>{db.sales.push({id:'bad',no:999,date:today(),items:[],total:10,dueAmount:50,payMethod:'credit',branch:'main'});},
      'duplicate invoice number':()=>{db.sales.push({id:'a1',no:7,date:today(),items:[],total:0,branch:'main'},{id:'a2',no:7,date:today(),items:[],total:0,branch:'main'});},
      'NaN cost':()=>{findProduct('zp').cost=NaN;},
      'cash drawer below zero':()=>{db.cash.push({id:'x',type:'out',amount:999999,date:today(),acct:'cash'});},
    };
    for(const [name,plant] of Object.entries(tries)){reset();plant();out[name]=__inv().length>0;}
    reset();out.clean=__inv().length===0;return out;});
  for(const [name,caught] of Object.entries(planted))expect(caught,name).toBe(true);
  expect(errors).toEqual([]);
});
