const {test,expect}=require('@playwright/test');const {boot}=require('./support/shop');test.use({serviceWorkers:'block'});
test('owner opens warehouse management globally and adds an empty warehouse without changing item stock',async({page})=>{
 await boot(page);await expect(page.locator('#snsWarehouseManager')).toBeVisible();await page.locator('#snsWarehouseManager').click();await page.getByRole('button',{name:'+ إضافة مخزن',exact:true}).click();await page.locator('#b_name').fill('مخزن جديد');await page.getByRole('button',{name:'حفظ',exact:true}).click();
 expect(await page.evaluate(()=>({names:db.branches.map(b=>b.name),qty:db.products[0].qty,bq:db.products[0].bq,current}))).toEqual({names:['الأساسي','البيت','مخزن جديد'],qty:10,bq:{main:5,home:5},current:'branchStock'});
 await expect(page.locator('#content')).toContainText('مخزن جديد');
});
test('duplicate warehouse names and repeated submit do not create duplicate warehouses',async({page})=>{
 await boot(page);await page.evaluate(()=>snsAddWarehouse());await page.locator('#b_name').fill('البيت');await page.evaluate(()=>saveBranch(''));expect(await page.evaluate(()=>db.branches.length)).toBe(2);await expect(page.locator('#toast')).toContainText('موجود بالفعل');
 await page.locator('#b_name').fill('جديد');await page.evaluate(()=>{saveBranch('');saveBranch('');});expect(await page.evaluate(()=>db.branches.length)).toBe(3);
});
test('item summaries show every warehouse and total across products, purchase and POS',async({page})=>{
 await boot(page);await page.evaluate(()=>{db.branches.push({id:'third',name:'ثالث'},{id:'fourth',name:'رابع'});Object.assign(db.products[0],{qty:10,bq:{main:3,home:2,third:1,fourth:4}});go('products');});
 await expect(page.locator('[data-sns-stock-summary="cloth"]').first()).toContainText('رابع 4');await expect(page.locator('[data-sns-stock-summary="cloth"]').first()).toContainText('الإجمالي 10');
 await page.evaluate(()=>{invoiceForm('purchase');invLines=[{pid:'cloth',qty:1,price:20}];renderInvLines();calcInv();});await expect(page.locator('#modal [data-sns-stock-summary="cloth"]')).toContainText('رابع 4');
 await page.evaluate(()=>{closeModal();globalSearch();globalSearchRun('TEST-71');});await expect(page.locator('#gsResults')).toContainText('رابع 4');await page.evaluate(()=>{closeModal();go('pos');});await expect(page.locator('[data-sns-stock-summary="cloth"]').first()).toContainText('رابع 4');
});
test('cashier cannot open warehouse creation or save warehouse settings',async({page})=>{
 await boot(page);await page.evaluate(()=>{db.settings.role='cashier';snsRefreshOwnerStockButton();snsAddWarehouse();branchForm();});await expect(page.locator('#snsWarehouseManager')).toBeHidden();await expect(page.locator('#b_name')).toHaveCount(0);expect(await page.evaluate(()=>db.branches.length)).toBe(2);
});
test('warehouse with stock or purchase allocation history cannot be deleted',async({page})=>{
 await boot(page);await page.evaluate(async()=>{confirmBox=async()=>true;await delBranch('home');});expect(await page.evaluate(()=>db.branches.length)).toBe(2);
 await page.evaluate(async()=>{db.products[0].bq.home=0;db.purchases=[{id:'receipt',branch:'main',items:[{receivedByWarehouse:{home:2}}]}];await delBranch('home');});expect(await page.evaluate(()=>db.branches.length)).toBe(2);await expect(page.locator('#toast')).toContainText('مرتبط');
});
test('mobile owner reaches management and stock lookup without horizontal overflow',async({page})=>{
 await page.setViewportSize({width:390,height:844});await boot(page);await expect(page.locator('#snsWarehouseManager')).toBeVisible();await page.locator('#snsWarehouseManager').click();await expect(page.getByRole('button',{name:'+ إضافة مخزن',exact:true})).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
