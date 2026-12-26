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
    db.products=[{id:'cur',name:'ستارة 10 سم',cat:'إكسسوار',price:40,cost:20,unit:'قطعة',qty:500,bq:{main:500},packSize:50,variants:[{name:'فضي',extra:22},{name:'دهبي',extra:160},{name:'اسود',extra:117}]},{id:'m',name:'مخدة',cat:'عام',qty:50,bq:{main:50},price:500,cost:300,unit:'قطعة'},{id:'k',name:'قطيفة',cat:'أقمشة',qty:0,bq:{},price:140,cost:80,unit:'متر',upholstery:{kind:'fabric',roll:'T-7',color:'كحلي'}}];
    db.suppliers=[{id:'s1',name:'مصنع المحلة',phone:'01000000000',balance:0}];
    window.__printed=[];window.open=()=>{const doc={html:'',write(h){this.html+=h;},close(){window.__printed.push(this.html);}};return {document:doc,focus(){},print(){},close(){},closed:false};};
    window.confirmBox=async()=>true;window.__wa=[];window.waSendMsg=(phone,msg)=>window.__wa.push(msg);
    _rebuildProdIdx();_rebuildCustIdx();applyBrand();applyLang();go('pos');});
  return errors;
}

test('the warehouse stock screen fills quantities from a file by code or exact name, and saves only after review',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{
    db.products.push({id:'d1',name:'دبوس 10×13 لورد',sku:'TAQ-A-073',cat:'عام',unit:'علبة',price:30,cost:20,qty:50,bq:{main:50}},
      {id:'r1',name:'فوم ريبوند 18 سم',sku:'TAQ-F-056',cat:'فوم',unit:'لوح',price:900,cost:700,qty:2,bq:{main:2}},
      {id:'r2',name:'فوم ريبوند 18 سم',sku:'',cat:'فوم',unit:'لوح',price:900,cost:700,qty:2,bq:{home:2}},
      {id:'b1',name:'بستلة كوله ماجيك 14 كيلو',sku:'TAQ-A-070',cat:'عام',unit:'قطعة',price:1500,cost:1200,qty:1,bq:{main:1}});
    _rebuildProdIdx();go('products');snsBulkStock();});
  await page.locator('#snsBulkWarehouse').selectOption('home');
  const csv=['الكود,الصنف,الكمية','TAQ-A-073,دبوس 10×13 لورد,5','TAQ-A-073,دبوس 10×13 لورد,٢',',بستلة كوله ماجيك 14 كيلو,1',',فوم ريبوند 18 سم,3',
    'TAQ-F-056,فوم ريبوند 18 سم,1',',جالون رش البرنس 3 كيلو,1',',ستارة 10 سم,abc',',مخدة,0'].join('\n');
  await page.locator('#snsBulkFile').setInputFiles({name:'stock.csv',mimeType:'text/csv',buffer:Buffer.from('\ufeff'+csv,'utf8')});
  const summary=page.locator('#snsBulkFileSummary');
  await expect(summary).toContainText('اتملت كمية 3 صنف');
  await expect(summary).toContainText('مالقيتش صنف بالاسم ده (1): جالون رش البرنس 3 كيلو');
  await expect(summary).toContainText('الاسم ده لأكتر من صنف، اكتب الكود في الملف (1): فوم ريبوند 18 سم');
  await expect(summary).toContainText('كمية مش مفهومة');
  await expect(page.locator('tr.sns-bulk-filled')).toHaveCount(3);
  await expect(page.locator('tr[data-bulk="d1"] input')).toHaveValue('7');
  await expect(page.locator('tr[data-bulk="r1"] input')).toHaveValue('1');
  await expect(page.locator('tr[data-bulk="r2"] input')).toHaveValue('');
  expect(await page.evaluate(()=>findProduct('d1').bq)).toEqual({main:50});
  await page.locator('#snsBulkSave').click();
  await expect.poll(()=>page.evaluate(()=>[findProduct('d1').bq,findProduct('d1').qty,findProduct('r1').bq,findProduct('b1').bq])).toEqual([{main:50,home:7},57,{main:2,home:1},{main:1,home:1}]);
  expect(await page.evaluate(()=>db.stockMoves.filter(m=>['d1','r1','b1'].includes(m.pid)).every(m=>m.type==='opening'||/opening|رصيد/.test(m.type+m.note))) ).toBe(true);
  expect(errors).toEqual([]);
});

test('an Excel file works the same way',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{db.products.push({id:'s7',name:'ستارة 7سم',sku:'TAQ-A-038',cat:'إكسسوار',unit:'قطعة',price:5,cost:3,qty:56,bq:{main:56}});_rebuildProdIdx();go('products');snsBulkStock();});
  await page.locator('#snsBulkWarehouse').selectOption('home');
  await page.locator('#snsBulkFile').setInputFiles(require('path').join(__dirname,'fixtures','bulk-stock-r98.xlsx'));
  await expect(page.locator('#snsBulkFileSummary')).toContainText('اتملت كمية 1 صنف');
  await expect(page.locator('tr[data-bulk="s7"] input')).toHaveValue('150');
  expect(errors).toEqual([]);
});

test('opening the stock file from «استيراد الأصناف» by mistake lands in the warehouse stock entry, filled',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{db.products.push({id:'s7',name:'ستارة 7سم',sku:'TAQ-A-038',cat:'إكسسوار',unit:'قطعة',price:5,cost:3,qty:56,bq:{main:56}});_rebuildProdIdx();go('products');
    snsImportOptions('products');});
  await page.locator('#modal .sns-route-card').first().click();
  await page.locator('#modal input[type=file]').first().setInputFiles(require('path').join(__dirname,'fixtures','bulk-stock-r98.xlsx'));
  await expect(page.locator('#snsBulkSave')).toBeVisible();
  await expect(page.locator('#snsBulkFileSummary')).toContainText('الملف ده كميات لأصناف موجودة');
  await expect(page.locator('tr[data-bulk="s7"] input')).toHaveValue('150');
  await expect(page.locator('#toast')).not.toContainText('لازم يكون فيه عمود');
  expect(await page.evaluate(()=>findProduct('s7').qty)).toBe(56);
  expect(errors).toEqual([]);
});

test('a new-items file with an «الصنف» column is accepted by «استيراد الأصناف»',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{go('products');csvPreview('products','الكود,الصنف,السعر,الكمية\nNEW-1,شريط جديد,10,5');});
  await expect(page.locator('#modal')).toContainText('جاهز للاستيراد');
  await expect(page.locator('#toast')).not.toContainText('لازم يكون فيه عمود');
  expect(errors).toEqual([]);
});

test('typing in the customer search right after opening the till stays there; with nothing chosen the product search gets the cursor',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{go('dashboard');go('pos');document.getElementById('posCustSearch').focus();});
  await page.keyboard.type('ورشة');
  await page.waitForTimeout(300);
  expect(await page.evaluate(()=>[document.activeElement.id,document.getElementById('posCustSearch').value,document.getElementById('posSearch').value])).toEqual(['posCustSearch','ورشة','']);
  await expect(page.locator('.sns-finder-row[data-id]').first()).toContainText('ورشة الأمل');
  await page.evaluate(()=>{document.activeElement.blur();go('dashboard');go('pos');});
  await expect.poll(()=>page.evaluate(()=>document.activeElement.id)).toBe('posSearch');
  expect(errors).toEqual([]);
});
