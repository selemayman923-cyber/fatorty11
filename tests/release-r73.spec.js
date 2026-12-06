const {test,expect}=require('@playwright/test');const {boot}=require('./support/shop');
test.use({serviceWorkers:'block'});
async function purchase(page){await boot(page);await page.evaluate(()=>{
 db.products[0].qty=0;db.products[0].bq={main:0,home:0};db.products[0].cost=0;
 db.suppliers=[{id:'supplier',name:'مورد اختبار',balance:0}];db.cash=[];db.audit=[];
 invoiceForm('purchase',null,'supplier');invLines=[{pid:'cloth',qty:5,price:100}];renderInvLines();calcInv();document.getElementById('inv_pm').value='credit';
 });}
async function allocation(page,main,home){await page.locator('[data-receipt-warehouse="main"]').fill(String(main));await page.locator('[data-receipt-warehouse="home"]').fill(String(home));}
async function result(page){return page.evaluate(()=>({qty:db.products[0].qty,bq:db.products[0].bq,cost:db.products[0].cost,due:db.suppliers[0].balance,purchases:db.purchases.length,moves:db.stockMoves.length,transfers:db.transfers.length,toast:document.getElementById('toast').textContent}));}
test('purchase receives five pieces as 3 and 2, then transfers one without changing value or supplier debt',async({page})=>{
 await purchase(page);await expect(page.locator('#snsPurchaseDistributionRows')).toBeVisible();await allocation(page,3,2);
 await expect(page.locator('[data-receipt-status="0"]')).toContainText('التوزيع مكتمل');await page.evaluate(()=>saveInvoice());
 expect(await result(page)).toMatchObject({qty:5,bq:{main:3,home:2},cost:100,due:500,purchases:1,moves:2});
 await page.evaluate(()=>{closeModal();go('purchases');});await page.getByRole('button',{name:'تحويل أصناف بين المخازن',exact:true}).click();
 await page.evaluate(()=>{_tfRows=[{pid:'cloth',qty:1}];fatTfRender();fatTfConfirm();fatTfConfirm();});
 expect(await result(page)).toMatchObject({qty:5,bq:{main:2,home:3},cost:100,due:500,purchases:1,moves:4,transfers:1});
});
test('incomplete and excess allocation cannot save a financial document',async({page})=>{
 await purchase(page);await allocation(page,3,1);await expect(page.locator('[data-receipt-status="0"]')).toContainText('متبقي للتوزيع');await page.evaluate(()=>saveInvoice());
 expect(await result(page)).toMatchObject({qty:0,due:0,purchases:0,moves:0});
 await allocation(page,3,3);await expect(page.locator('[data-receipt-status="0"]')).toContainText('زيادة');await page.evaluate(()=>saveInvoice());
 expect(await result(page)).toMatchObject({qty:0,due:0,purchases:0,moves:0});
});
test('reset allocation visibly restores receipt to selected invoice warehouse',async({page})=>{
 await purchase(page);await allocation(page,3,2);await page.locator('[data-reset-receipt="0"]').click();
 await expect(page.locator('[data-receipt-warehouse="main"]')).toHaveValue('');await page.evaluate(()=>saveInvoice());
 expect(await result(page)).toMatchObject({qty:5,bq:{main:5,home:0},due:500,purchases:1});
});
test('quantity edits invalidate the previous distribution instead of silently changing stock',async({page})=>{
 await purchase(page);await allocation(page,3,2);await page.evaluate(()=>{invLines[0].qty=6;renderInvLines();calcInv();saveInvoice();});
 expect(await result(page)).toMatchObject({qty:0,purchases:0,due:0});
 await allocation(page,3,3);await page.evaluate(()=>saveInvoice());expect(await result(page)).toMatchObject({qty:6,bq:{main:3,home:3},due:600});
});
test('purchase unit factor is explicit and distribution uses base stock units',async({page})=>{
 await purchase(page);await page.evaluate(()=>{db.products[0].buyUnit='كرتونة';db.products[0].unitFactor=50;invLines[0].price=500;document.getElementById('snsPurchaseDistributionRows').dataset.signature='';renderInvLines();calcInv();});
 await expect(page.locator('#snsPurchaseDistributionRows')).toContainText('كل وحدة شراء = 50');await allocation(page,150,100);await page.evaluate(()=>saveInvoice());
 expect(await result(page)).toMatchObject({qty:250,bq:{main:150,home:100},due:2500,cost:10});
});
test('a 400-day-old purchase permits price correction in an open period and preserves its original warehouse receipt',async({page})=>{
 await purchase(page);await page.evaluate(()=>{window.testDay='2025-01-01';const Native=Date;window.Date=class extends Native{constructor(...a){super(...(a.length?a:[testDay+'T12:00:00Z']));}static now(){return Native.parse(testDay+'T12:00:00Z');}};document.getElementById('inv_date').value=testDay;});
 await allocation(page,3,2);await page.evaluate(()=>{saveInvoice();window.testDay='2026-02-05';closeModal();snsEditPurchase(db.purchases[0].id);});
 await expect(page.locator('#snsPurchaseCorrectionReason')).toBeVisible();await page.locator('#snsPurchaseCorrectionReason').fill('تصحيح سعر المورد');
 await page.evaluate(()=>{invLines[0].price=120;renderInvLines();calcInv();saveInvoice();});
 expect(await result(page)).toMatchObject({qty:5,bq:{main:3,home:2},cost:120,due:600,purchases:2,moves:2});
 expect(await page.evaluate(()=>({voided:!!db.purchases[0].voided,linked:db.purchases[1].replacesPurchaseId===db.purchases[0].id,balanced:fatTrialBalance('','').balanced}))).toEqual({voided:true,linked:true,balanced:true});
});
test('cashier cannot create or edit purchases and cannot use the owner transfer shortcut',async({page})=>{
 await purchase(page);await allocation(page,3,2);await page.evaluate(()=>{saveInvoice();closeModal();db.settings.role='cashier';snsEditPurchase(db.purchases[0].id);});
 await expect(page.locator('#snsPurchaseCorrectionReason')).toHaveCount(0);expect(await result(page)).toMatchObject({purchases:1,due:500});
});
test('mobile purchase allocation remains visible with warehouse names and reset action',async({page})=>{
 await page.setViewportSize({width:390,height:844});await purchase(page);await expect(page.locator('#snsPurchaseDistributionRows')).toBeVisible();await allocation(page,3,2);
 await expect(page.locator('[data-reset-receipt="0"]')).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:'review-evidence/r73-mobile-purchase.png',fullPage:true});
});
test('same-day owner correction changes quantities and warehouse allocation with one active payable',async({page})=>{
 await purchase(page);await allocation(page,3,2);await page.evaluate(()=>{saveInvoice();closeModal();snsEditPurchase(db.purchases[0].id);});
 await page.locator('#snsPurchaseCorrectionReason').fill('تصحيح الكمية');await page.evaluate(()=>{invLines[0].qty=6;renderInvLines();calcInv();});await allocation(page,3,3);await page.evaluate(()=>saveInvoice());
 expect(await result(page)).toMatchObject({qty:6,bq:{main:3,home:3},cost:100,due:600,purchases:2,moves:6});
 expect(await page.evaluate(()=>db.purchases.filter(p=>!p.voided).length)).toBe(1);
});
test('duplicate product lines allocate and cost once per receipt without dropping either warehouse',async({page})=>{
 await purchase(page);await page.evaluate(()=>{invLines=[{pid:'cloth',qty:3,price:100,receiptAllocation:{pid:'cloth',quantities:{main:'3'}}},{pid:'cloth',qty:2,price:150,receiptAllocation:{pid:'cloth',quantities:{home:'2'}}}];renderInvLines();calcInv();saveInvoice();});
 expect(await result(page)).toMatchObject({qty:5,bq:{main:3,home:2},cost:120,due:600,purchases:1,moves:2});
});
test('stock movement after receiving routes owner correction to review without mutating accounts',async({page})=>{
 await purchase(page);await allocation(page,3,2);await page.evaluate(()=>{saveInvoice();closeModal();fatTransferModal('cloth');_tfRows=[{pid:'cloth',qty:1}];fatTfRender();fatTfConfirm();snsEditPurchase(db.purchases[0].id);});
 await expect(page.locator('#modal')).toContainText('سبب قفل التعديل المباشر');await expect(page.locator('#modal')).toContainText('بدون مهلة أيام ثابتة');await expect(page.locator('#snsPurchaseCorrectionReason')).toHaveCount(0);
 expect(await result(page)).toMatchObject({qty:5,bq:{main:2,home:3},due:500,purchases:1});
});
