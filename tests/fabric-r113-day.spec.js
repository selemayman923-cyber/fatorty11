const { test, expect } = require('@playwright/test');
const { install } = require('./support/fabric-invariants');
test.use({ serviceWorkers: 'block', timezoneId: 'Africa/Cairo' });

// r113 — فحص يوم كامل في محل الأقمشة: بعد كل خطوة الثوابت لازم تفضل صح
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








const setup=()=>{
  db.products=[
   {id:'r1',name:'قطيفة ملكي',cat:'أقمشة',unit:'متر',qty:60,bq:{main:40,home:20},cost:80,price:140,upholstery:{kind:'fabric',roll:'T-7',color:'كحلي'}},
   {id:'r3',name:'كتان مصري',cat:'أقمشة',unit:'متر',qty:35,bq:{main:5,home:30},cost:60,price:95,upholstery:{kind:'fabric',roll:'T-3',color:'رمادي'}},
   {id:'rb',name:'فوم ريبوند ك70',cat:'إسفنج',qty:3,bq:{main:3,home:0},price:5000,cost:3000,upholstery:{kind:'foam',density:70}},
   {id:'gl',name:'غرا تنجيد',cat:'إكسسوارات',unit:'قطعة',qty:40,bq:{main:40,home:0},cost:45,price:70}];
  db.customers=[{id:'w1',name:'ورشة الأمل',phone:'01100000000',balance:0,creditLimit:5000}];
  _rebuildProdIdx();_rebuildCustIdx();
  window.__inv=()=>{const bad=[];const near=(a,b)=>Math.abs(a-b)<1e-6;
    for(const p of db.products){const sum=Object.values(p.bq||{}).reduce((s,v)=>s+(+v||0),0);
      if(!near(sum,+p.qty||0))bad.push(`bq≠qty ${p.id}: ${sum} vs ${p.qty}`);
      for(const [b,v] of Object.entries(p.bq||{}))if(+v<-1e-9)bad.push(`negative ${p.id}@${b}: ${v}`);}
    const tb=fatTrialBalance('','');if(!tb.balanced)bad.push('trial balance not balanced');
    for(const c of db.customers){let bal=0;for(const r of snsPartyStatementRows('customer',c))bal+=(+r.debit||0)-(+r.credit||0);
      if(Math.abs(bal-(+c.balance||0))>0.009)bad.push(`customer ${c.id} statement ${bal} vs balance ${c.balance}`);}
    const nos=db.sales.map(s=>(s.devNo||'')+'#'+s.no);if(new Set(nos).size!==nos.length)bad.push('duplicate sale numbers '+nos.join(','));
    return bad;};
  go('pos');};
const inv=async(page,step)=>{const bad=await page.evaluate(()=>__inv());expect(bad,`after ${step}`).toEqual([]);};

test('a whole fabric-shop day keeps stock, balances and the books right after every step',async({page})=>{
  await page.setViewportSize({width:1280,height:800});
  const errors=await openShop(page);
  await page.evaluate(setup);
  await install(page); // r114: الثوابت المشتركة الأقوى (حركة المخزون، الموردين، الخزينة، الحجز)
  await inv(page,'opening');

  // ☀️ 3.5 m of velvet to the workshop on credit
  await page.locator('.pos-card[data-pid="r1"]').click();
  await page.locator('#up_pick_mode').selectOption('fabric_cm');
  await page.locator('#up_pick_amount').fill('350');
  await page.locator('#up_pick_add').click();
  await page.locator('#posCustSearch').fill('ورشة');
  await page.locator('.sns-finder-row').first().click();
  await page.locator('#posPay').selectOption('credit');
  await page.locator('#posCheckoutBtn').click();
  await expect(page.locator('#modal .sns-credit-doc')).toBeVisible();
  await page.evaluate(()=>closeModal());
  let s=await page.evaluate(()=>({qty:findProduct('r1').qty,main:findProduct('r1').bq.main,bal:findCustomer('w1').balance,total:db.sales.at(-1).total}));
  expect(s).toEqual({qty:56.5,main:36.5,bal:490,total:490});
  await inv(page,'credit fabric sale');

  // ☀️ foam 190 × 120 × 20 cm at 5000 / m³ minus 100 EGP, cash → 2180
  await page.evaluate(()=>posTap('rb'));
  await page.locator('#up_pick_mode').selectOption('size');
  await page.locator('#up_pick_length_unit').selectOption('cm');
  await page.locator('#up_pick_width').fill('120');
  await page.locator('#up_pick_length').fill('190');
  await page.locator('#up_pick_height').fill('20');
  await page.locator('#up_pick_disc_type').selectOption('amount');
  await page.locator('#up_pick_discount').fill('100');
  await expect(page.locator('#up_pick_info')).toContainText('2,180.00');
  await page.locator('#up_pick_add').click();
  await page.evaluate(()=>posCheckout());
  await expect.poll(()=>page.evaluate(()=>db.sales.length)).toBe(2);
  s=await page.evaluate(()=>({total:db.sales.at(-1).total,foam:findProduct('rb').qty}));
  expect(s.total).toBe(2180);expect(s.foam).toBeCloseTo(3-0.456,9);
  await inv(page,'foam sale');

  // 🌇 1 m comes back from the 3.5 m
  await page.evaluate(()=>{closeModal();returnForm('sale',db.sales[0].id);});
  const ret=page.locator('#modal input[type=number]').first();
  await ret.fill('1');await ret.dispatchEvent('input');
  await page.evaluate(()=>saveReturn());
  await expect.poll(()=>page.evaluate(()=>db.returns.length)).toBe(1);
  // the returned piece is its own item (a cut), not merged back into the roll
  s=await page.evaluate(()=>{const cut=db.products.find(p=>p.sourceCut?.productId==='r1');
    return {roll:findProduct('r1').qty,cut:cut&&{qty:cut.qty,main:cut.bq.main,name:cut.name},bal:findCustomer('w1').balance};});
  expect(s).toEqual({roll:56.5,cut:{qty:1,main:1,name:'قصّة مرتجعة · قطيفة ملكي'},bal:350});
  await inv(page,'partial return');
  // a second return cannot take more than the 2.5 m left
  await page.evaluate(()=>returnForm('sale',db.sales[0].id));
  expect(await page.locator('#modal input[type=number]').first().getAttribute('max')).toBe('2.5');
  await page.evaluate(()=>closeModal());

  // 🌇 10 m of linen from the home store to the shop
  await page.evaluate(()=>{stockTransferForm('r3',null,null,'home');window._tfRows=[{pid:'r3',qty:10}];
    const to=document.getElementById('tf_to');to.value='main';to.dispatchEvent(new Event('change'));fatTfConfirm();});
  await expect.poll(()=>page.evaluate(()=>findProduct('r3').bq.main)).toBe(15);
  s=await page.evaluate(()=>({qty:findProduct('r3').qty,home:findProduct('r3').bq.home}));
  expect(s).toEqual({qty:35,home:20});
  await inv(page,'transfer');

  // 🌇 count the shop: velvet is 0.5 m over, glue has 2 extra; the home store must not move
  await page.evaluate(()=>{closeModal();go('products');stockCountForm();});
  await page.locator('#cnt_r1').fill('37'); // 36.5 → 37 (+0.5)
  await page.locator('#cnt_gl').fill('42');
  await page.evaluate(()=>snsReviewStockCount());
  await page.locator('#snsPostCountReview').click();
  await expect.poll(()=>page.evaluate(()=>findProduct('r1').bq.main)).toBe(37);
  s=await page.evaluate(()=>({r1:findProduct('r1').bq,gl:findProduct('gl').bq,glq:findProduct('gl').qty}));
  expect(s).toEqual({r1:{main:37,home:20},gl:{main:42,home:0},glq:42});
  expect(await page.evaluate(()=>findProduct('r1').qty)).toBe(57);
  await inv(page,'stock count');

  // 🌙 collect 200 from the workshop
  await page.evaluate(()=>{closeModal();window.promptBox=async()=>'200';window.fatAskAccount=async()=>'cash';});
  await page.evaluate(()=>snsSettleParty('sale','w1'));
  await expect.poll(()=>page.evaluate(()=>findCustomer('w1').balance)).toBe(150);
  await inv(page,'collection');

  // 🌙 backup, empty the device, restore: every number comes back
  const before=await page.evaluate(async()=>{
    const snap=()=>JSON.stringify({p:db.products.map(p=>[p.id,p.qty,p.bq,p.sourceCut||null]),c:db.customers.map(c=>[c.id,c.balance]),
      s:db.sales.map(s=>[s.id,s.no,s.total,s.dueAmount||0]),r:db.returns.length,m:db.stockMoves.length,cash:db.cash.length,seq:db.seq});
    const was=snap();let blob=null;const orig=URL.createObjectURL;URL.createObjectURL=b=>{blob=b;return 'blob:x';};
    exportFullBackup();URL.createObjectURL=orig;const text=await blob.text();
    for(const k of ['sales','purchases','products','customers','suppliers','cash','expenses','returns','stockMoves','journal','quotes','heldSales','transfers'])db[k]=[];
    _rebuildProdIdx();_rebuildCustIdx();
    CURRENT_ORG='day-shop';CURRENT_UID='day-owner';CURRENT_ROLE='manager';
    window.__restored=new Promise(done=>{const t=setInterval(()=>{if(db.products.length){clearInterval(t);done();}},50);});
    restoreFullBackup({files:[new File([text],'b.json')]});
    return was;});
  await page.waitForTimeout(300);
  const toast=await page.locator('#toast').innerText().catch(()=>'');
  const after=await page.evaluate(async()=>{await Promise.race([window.__restored,new Promise(r=>setTimeout(r,4000))]);
    return JSON.stringify({p:db.products.map(p=>[p.id,p.qty,p.bq,p.sourceCut||null]),c:db.customers.map(c=>[c.id,c.balance]),
      s:db.sales.map(s=>[s.id,s.no,s.total,s.dueAmount||0]),r:db.returns.length,m:db.stockMoves.length,cash:db.cash.length,seq:db.seq});});
  expect(after,'restore toast: '+toast).toBe(before);
  await inv(page,'restore');

  // 🌙 day summary in shop units
  const day=await page.evaluate(()=>snsUpholsteryDaySummary());
  expect(JSON.stringify(day)).toContain('3.5');
  expect(errors).toEqual([]);
});
