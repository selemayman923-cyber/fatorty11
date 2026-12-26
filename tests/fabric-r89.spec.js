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
    const P=(id,name,color,roll)=>({id,name,cat:'أقمشة',qty:30,bq:{main:10,home:20},price:140,cost:80,unit:'متر',upholstery:{kind:'fabric',roll,color,widthCm:140}});
    db.products=[P('a','قطيفة','كحلي','T-0001'),P('b','قطيفة','بيج','T-0002'),P('c','شانيليا','بيج','T-0003')];
    window.confirmBox=async()=>true;_rebuildProdIdx();applyBrand();applyLang();go('pos');});
  return errors;
}

const MOCK=session=>`const fail=()=>({error:{message:'TypeError: Failed to fetch'},data:null});
  const q=()=>{const b={select:()=>b,eq:()=>b,in:()=>b,is:()=>b,order:()=>b,range:async()=>fail(),maybeSingle:async()=>fail(),single:async()=>fail(),upsert:async()=>fail(),then:(r)=>r(fail())};return b;};
  window.supabase={createClient:()=>({from:q,rpc:async()=>fail(),channel:()=>({on(){return this},subscribe(){return this}}),removeChannel(){},
    auth:{getSession:async()=>({data:{session:${session}}}),getUser:async()=>({data:{user:${session}?.user||null}}),onAuthStateChange:(cb)=>{return {data:{subscription:{unsubscribe(){}}}};}}})};`;

test('a barcode scanner typing on an Arabic keyboard still finds the roll (ف-0001 = T-0001)',async({page})=>{
  const errors=await openShop(page);
  await page.locator('#posSearch').fill('ف-0002');
  await page.locator('#posSearch').press('Enter');
  await expect(page.locator('#modal h3')).toContainText('T-0002 / بيج');
  await page.evaluate(()=>closeModal());
  await page.locator('#posBarcode').fill('ف-0001');
  await page.locator('#posBarcode').press('Enter');
  await expect(page.locator('#modal h3')).toContainText('T-0001 / كحلي');
  expect(errors).toEqual([]);
});

test('when the small browser storage is full the sync batch is kept in IndexedDB and read back after reopening',async({page})=>{
  const errors=await openShop(page);
  const result=await page.evaluate(async()=>{
    CURRENT_UID='u1';CURRENT_ORG='o1';
    const filler=[];try{for(let i=0;i<400;i++){localStorage.setItem('fill'+i,'x'.repeat(50000));filler.push(i);}}catch(_){}
    db.sales=Array.from({length:300},(_,i)=>({id:'s'+i,no:i+1,date:today(),items:[{pid:'a',name:'قطيفة',qty:1,price:140}],total:140,note:'x'.repeat(200)}));
    snsSaveOutbox({upserts:[{kind:'sales',local_id:'s1'}]});
    const marker=localStorage.getItem('hesaby_cache_u1:o1::outbox')||'';
    await new Promise(resolve=>setTimeout(resolve,300));
    const fromMemory=snsReadOutbox()?.batch?.upserts?.length;
    SNS_OUTBOX_MEMORY=null;                       // زي ما البرنامج يتقفل ويتفتح
    let before='';try{snsReadOutbox();}catch(error){before=error.message;}
    await snsPreloadOutbox();
    const afterReopen=snsReadOutbox()?.local?.sales?.length;
    snsClearOutbox();
    const cleared=localStorage.getItem('hesaby_cache_u1:o1::outbox');
    for(const i of filler)localStorage.removeItem('fill'+i);
    CURRENT_UID=null;CURRENT_ORG=null;
    return {marker:marker.startsWith('{"snsOutboxIdb":'),fromMemory,before,afterReopen,cleared};
  });
  expect(result).toEqual({marker:true,fromMemory:1,before:'SNS_OUTBOX_NOT_LOADED',afterReopen:300,cleared:null});
  expect(errors).toEqual([]);
});

test('an online shop opens with no internet on its last synced data, sells, and keeps the sale across a restart',async({page})=>{
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route(/^https?:\/\/(?!localhost[:/])/,r=>r.abort());
  let session='null';
  await page.route('**/vendor/supabase.min.js',r=>r.fulfill({contentType:'application/javascript',body:MOCK(session)}));
  await page.addInitScript(()=>{localStorage.setItem('fat_mode','online');if(sessionStorage.getItem('offlineNav'))Object.defineProperty(Navigator.prototype,'onLine',{get:()=>false});});
  await page.goto('/index.html');
  await page.evaluate(async()=>{
    localStorage.setItem('sns_last_org:u1',JSON.stringify({org:'o1',role:'manager',owned:true}));
    localStorage.setItem('sns_last_sub:o1',JSON.stringify({plan:'pro',status:'active'}));
    const product={id:'p1',name:'قطيفة',cat:'أقمشة',qty:10,bq:{main:10},price:140,cost:80,unit:'متر',upholstery:{kind:'fabric',roll:'T-1',color:'كحلي'}};
    const snap={products:{p1:JSON.stringify(product)},branches:{main:JSON.stringify({id:'main',name:'المحل'})},
      __settings:JSON.stringify({settings:{company:'أقمشة النور',termsAccepted:true,_guideShown:true,onboarded:true,activity:'upholstery',activeBranch:'main',vat:0},seq:{sale:41}})};
    await fatIdbSet('hesaby_cache_u1:o1::sync',JSON.stringify({uid:'u1',org:'o1',at:Date.now(),snap,ids:{products:{p1:'row-1'}}}));
    sessionStorage.setItem('offlineNav','1');
  });
  session="{user:{id:'u1',email:'owner@shop.test'}}";
  await page.reload();
  await expect.poll(()=>page.evaluate(()=>window._snsBootedOffline||null),{timeout:10000}).toBe('snapshot');
  expect(await page.evaluate(()=>[CURRENT_ORG,V2_READY,db.settings.company,db.products.map(p=>p.name)])).toEqual(['o1',true,'أقمشة النور',['قطيفة']]);
  await expect(page.locator('#snsIndustry')).toBeHidden();
  await page.evaluate(()=>{closeModal();snsSetActivity('upholstery');go('pos');});
  await page.locator('.pos-card[data-pid="p1"]').click();
  await page.locator('#up_pick_mode').selectOption('fabric_cm');await page.locator('#up_pick_amount').fill('300');await page.locator('#up_pick_add').click();
  await page.locator('#posCheckoutBtn').click();
  await expect.poll(()=>page.evaluate(()=>!!localStorage.getItem('hesaby_cache_u1:o1::outbox'))).toBe(true);
  await page.reload();
  await expect.poll(()=>page.evaluate(()=>window._snsBootedOffline||null),{timeout:10000}).toBe('outbox');
  expect(await page.evaluate(()=>[db.sales.map(s=>s.no),findProduct('p1').bq])).toEqual([[41],{main:7}]);
  expect(errors).toEqual([]);
});

test('the owner assigns every item with unplaced stock to a warehouse in one step',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{findProduct('a').bq={home:20};findProduct('b').bq={};go('dashboard');});
  const row=page.locator('.sns-att-row',{hasText:'صنف رصيدهم مش متسجل على مخزن'});
  await expect(row).toContainText('2 صنف');
  await row.getByRole('button',{name:'وزّعهم مرة واحدة'}).click();
  await page.locator('#snsStuckAll').selectOption('home');
  await page.locator('#snsStuckTable tbody tr[data-product="b"] select').selectOption('main');
  await page.locator('#snsStuckSave').click();
  expect(await page.evaluate(()=>['a','b','c'].map(id=>findProduct(id).bq))).toEqual([{home:30},{main:30},{main:10,home:20}]);
  await expect(page.locator('.sns-att-row',{hasText:'مش متسجل على مخزن'})).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('a cashier cannot open item editing or a stock count even if called directly',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{CURRENT_UID='u-c';CURRENT_ORG='shop-1';CURRENT_ROLE='cashier';V2_READY=true;window._fatMyBranch='main';db.settings.role='cashier';applyBrand();});
  await page.evaluate(()=>productForm('a'));
  await expect(page.locator('#toast')).toContainText('تعديل الأصناف');
  await expect(page.locator('#modalBg')).not.toHaveClass(/open/);
  await page.evaluate(()=>stockCountForm());
  await expect(page.locator('#toast')).toContainText('الجرد');
  await expect(page.locator('#modalBg')).not.toHaveClass(/open/);
  expect(errors).toEqual([]);
});
