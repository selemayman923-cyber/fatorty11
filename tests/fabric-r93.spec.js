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

test('an advance paid to a supplier gets a payment voucher that says it is an advance and what we now hold with them',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{db.cash.push({id:'dep',type:'in',amount:1000,desc:'إيداع',date:today(),ts:new Date().toISOString(),acct:'cash'});snsSupplierFinance('advance','s1');});
  const form=page.locator('[data-supplier-finance]');
  await form.locator('[name=amount]').fill('250');
  await form.locator('[name=reason]').fill('عربون أتواب الموسم');
  await page.evaluate(()=>snsSaveSupplierFinance(document.querySelector('[data-supplier-finance]')));
  await expect(page.locator('#toast')).toContainText('سند صرف رقم 1');
  await page.locator('#toast button').click();
  const voucher=page.locator('#modal .sns-voucher');
  await expect(voucher).toContainText('دفعة مقدمة للمورد — عربون أتواب الموسم');
  await expect(voucher.locator('.sns-credit-total')).toContainText('رصيد مقدم لينا عند المورد بعد الدفعة');
  await expect(voucher.locator('.sns-credit-total')).toContainText('250.00');
  await expect(voucher.locator('.sns-receipt-words')).toHaveText('ميتين وخمسين جنيه فقط لا غير');
  expect(await page.evaluate(()=>[findSupplier('s1').balance,fatTrialBalance('','').balanced])).toEqual([-250,true]);
  expect(errors).toEqual([]);
});

test('the day close counts credit sales at what was paid at the till and lists collections and supplier payments on their own',async({page})=>{
  const errors=await openShop(page);
  await page.locator('.pos-card[data-pid="m"]').click();await page.locator('#posCheckoutBtn').click();await page.evaluate(()=>closeModal());
  await page.locator('.pos-card[data-pid="m"]').click();
  await page.locator('#posCustSearch').fill('ورشة');await page.locator('.sns-finder-row').first().click();
  await page.locator('#posPay').selectOption('partial');await page.locator('#posPartialPaid').fill('100');
  await page.locator('#posCheckoutBtn').click();await page.evaluate(()=>closeModal());
  await answer(page,'300','vf');
  await page.evaluate(()=>snsSettleParty('sale','c1'));
  await page.evaluate(()=>{findSupplier('s1').balance=1000;});
  await answer(page,'200','cash');
  await page.evaluate(()=>snsSettleParty('purchase','s1'));
  await page.evaluate(()=>{db.settings.ownerPhone='01000000001';shiftCloseModal();});
  const modal=page.locator('#modal');
  const row=label=>modal.locator('tr').filter({hasText:label}).first();
  await expect(row('💵 كاش')).toContainText('600.00');
  await expect(row('📝 آجل')).toContainText('400.00');
  await expect(row('تحصيلات من العملاء')).toContainText('(1 إيصال)');
  await expect(row('تحصيلات من العملاء')).toContainText('300.00');
  await expect(modal.locator('.sns-shift-docs tr').filter({hasText:'فودافون كاش'})).toContainText('300.00');
  await expect(row('سداد للموردين')).toContainText('200.00');
  await page.locator('#modal button:has-text("إرسال للمالك")').click();
  const report=await page.evaluate(()=>window.__wa.at(-1));
  expect(report).toContain('منها آجل: 400.00');
  expect(report).toContain('تحصيلات من العملاء: 300.00');
  expect(report).toContain('سداد للموردين: 200.00');
  expect(errors).toEqual([]);
});
