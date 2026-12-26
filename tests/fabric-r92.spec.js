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
    Object.assign(db.settings,{company:'أقمشة النور',role:'manager',cashierMustShift:false,termsAccepted:true,_guideShown:true,activeBranch:'main',vat:0});
    db.branches=[{id:'main',name:'المحل'},{id:'home',name:'مخزن البيت'}];SUB={plan:'pro',status:'active'};
    db.banks=[{id:'vf',name:'فودافون كاش',accountType:'wallet',opening:0}];
    db.customers=[{id:'c1',name:'ورشة الأمل',phone:'01100000000',balance:0}];
    db.products=[{id:'m',name:'مخدة',cat:'عام',qty:50,bq:{main:50},price:500,cost:300,unit:'قطعة'},{id:'k',name:'قطيفة',cat:'أقمشة',qty:0,bq:{},price:140,cost:80,unit:'متر',upholstery:{kind:'fabric',roll:'T-7',color:'كحلي'}}];
    db.suppliers=[{id:'s1',name:'مصنع المحلة',phone:'01000000000',balance:0}];
    window.__printed=[];window.open=()=>{const doc={html:'',write(h){this.html+=h;},close(){window.__printed.push(this.html);}};return {document:doc,focus(){},print(){},close(){},closed:false};};
    window.confirmBox=async()=>true;window.__wa=[];window.waSendMsg=(phone,msg)=>window.__wa.push(msg);
    _rebuildProdIdx();_rebuildCustIdx();applyBrand();applyLang();go('pos');});
  return errors;
}
const answer=(page,amount,account='cash')=>page.evaluate(([amount,account])=>{window.promptBox=async()=>String(amount);window.fatAskAccount=async()=>account;},[amount,account]);
async function creditPurchase(page,metres,price){
  await page.evaluate(([metres,price])=>{go('purchases');invoiceForm('purchase',null,'s1');invLines=[{pid:'k',qty:metres,price}];renderInvLines();calcInv();},[metres,price]);
  await page.locator('#inv_pm').selectOption('credit');
  await page.evaluate(()=>saveInvoice());
  await expect(page.locator('#modalBg.open')).toBeVisible();
}

test('a factory invoice names the roll and colour of every fabric line',async({page})=>{
  const errors=await openShop(page);
  await creditPurchase(page,50,80);
  await expect(page.locator('#modal tbody tr').first().locator('td').first()).toContainText('قطيفة · T-7 / كحلي');
  const id=await page.evaluate(()=>db.purchases[0].id);
  await page.evaluate(id=>{closeModal();printThermal('purchase',id);},id);
  expect(await page.evaluate(()=>window.__printed.at(-1))).toContain('قطيفة · T-7 / كحلي');
  expect(errors).toEqual([]);
});

test('paying a supplier gives a numbered payment voucher with the amount in words, the bills and what is still owed',async({page})=>{
  const errors=await openShop(page);
  await creditPurchase(page,50,80);await page.evaluate(()=>closeModal());
  await creditPurchase(page,10,80);await page.evaluate(()=>closeModal());
  await page.evaluate(()=>{db.cash.push({id:'dep',type:'in',amount:9000,desc:'إيداع',date:today(),ts:new Date().toISOString(),acct:'vf',bankId:'vf'});});
  await answer(page,'4200','vf');
  await page.evaluate(()=>snsSettleParty('purchase','s1'));
  await expect(page.locator('#toast')).toContainText('سند صرف رقم 1');
  await page.locator('#toast button').click();
  const voucher=page.locator('#modal .sns-voucher');
  await expect(voucher).toContainText('سند صرف نقدية');
  await expect(voucher).toContainText('صرفنا إلى السيد/ مصنع المحلة');
  await expect(voucher.locator('.sns-receipt-words')).toHaveText('أربعة آلاف وميتين جنيه فقط لا غير');
  await expect(voucher).toContainText('فودافون كاش');
  await expect(voucher).toContainText('اتسددت');
  await expect(voucher).toContainText('باقي عليها 600.00');
  await expect(voucher.locator('.sns-credit-total')).toContainText('600.00');
  await expect(voucher.locator('.sns-credit-sign')).toContainText('توقيع المورد');
  await page.locator('#modal button:has-text("حراري")').click();
  const thermal=await page.evaluate(()=>window.__printed.at(-1));
  expect(thermal).toContain('سند صرف نقدية #1');
  expect(thermal).toContain('4,200.00');
  await page.evaluate(()=>{closeModal();statement('supplier','s1');});
  await expect(page.locator('#modal tbody').first()).toContainText('سند صرف #1');
  const second=await page.evaluate(()=>db.purchases[1].id);
  await answer(page,'100','vf');
  await page.evaluate(id=>collectInvoice('purchase',id),second);
  await expect(page.locator('#toast')).toContainText('سند صرف رقم 2');
  await page.evaluate(id=>{closeModal();viewInvoice('purchase',id);},second);
  await expect(page.locator('#modal .sns-credit-receipts button')).toHaveCount(2);
  expect(await page.evaluate(()=>[findSupplier('s1').balance,fatTrialBalance('','').balanced,db.seq.voucher])).toEqual([500,true,2]);
  expect(errors).toEqual([]);
});

test('a collection receipt prints on the thermal printer too',async({page})=>{
  const errors=await openShop(page);
  await page.locator('.pos-card[data-pid="m"]').click();
  await page.locator('#posCustSearch').fill('ورشة');await page.locator('.sns-finder-row').first().click();
  await page.locator('#posPay').selectOption('credit');await page.locator('#posCheckoutBtn').click();
  await page.evaluate(()=>closeModal());
  await answer(page,'200');
  await page.evaluate(()=>snsSettleParty('sale','c1'));
  await page.locator('#toast button').click();
  await page.locator('#modal button:has-text("حراري")').click();
  const thermal=await page.evaluate(()=>window.__printed.at(-1));
  expect(thermal).toContain('إيصال استلام نقدية #1');
  expect(thermal).toContain('ورشة الأمل');
  expect(thermal).toContain('ميتين جنيه فقط لا غير');
  expect(thermal).toContain('300.00');
  expect(errors).toEqual([]);
});
