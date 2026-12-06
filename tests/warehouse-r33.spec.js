const { test, expect } = require('@playwright/test');

test.use({ serviceWorkers: 'block' });

async function boot(page, role) {
  await page.route(/^https?:\/\/(?!localhost[:/])/,route=>route.abort());
  await page.addInitScript(()=>localStorage.setItem('fat_mode','online'));
  await page.route('**/vendor/supabase.min.js',route=>route.fulfill({
    contentType:'application/javascript',
    body:"window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})}})};",
  }));
  await page.goto('/index.html');
  await expect(page.locator('#landing')).toBeVisible();
  await page.evaluate(role=>{
    hideLanding();hideAuthScreen();migrate();
    CURRENT_UID='owner-fixture';
    CURRENT_ORG='shop-fixture';
    CURRENT_ROLE=role;
    V2_READY=true;
    db.settings.role=role;
    db.settings.bizProfile={type:'upholstery'};
    db.settings.activeBranch='main';
    db.branches=[{id:'main',name:'المعرض'},{id:'remote',name:'مخزن البيت'}];
    SUB={plan:'trial',status:'active'};
    db.products=[{id:'red',name:'علب حمرا',sku:'RED',qty:30,price:10,cost:4,bq:{main:10,remote:20},boxStock:true,packSize:12}];
    _rebuildProdIdx();
    window.r33Calls=[];
    sb.rpc=async(name,args)=>{
      r33Calls.push([name,args]);
      return {data:args.p_action==='list'?
        [{id:'r',source_branch:'remote',target_branch:'main',product_id:'red',quantity:6,status:'pending',invoice_id:'sale-1'}]:
        {status:'pending'},error:null};
    };
  },role);
}

test('mobile cashier requests an item from the other warehouse and keeps the sale cart',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await boot(page,'cashier');
  await page.evaluate(()=>{
    window._fatMyBranch='main';
    go('pos');
    cart=[{pid:'red',qty:1,lid:'left-in-cart'}];
    snsStockLookup();
  });
  await page.locator('#snsStockLookupQuery').fill('RED');
  await page.getByRole('button',{name:'اطلب من المخزن',exact:true}).click();
  await page.locator('[name=quantity]').fill('6');
  await page.getByRole('button',{name:'إرسال الطلب',exact:true}).click();
  await expect(page.locator('#toast')).toContainText('اتسجل طلب المخزن');
  await page.evaluate(()=>snsWarehouseRequests('sale-1'));
  await expect(page.locator('#snsWarehouseList')).toContainText('بانتظار الاعتماد');
  await expect(page.locator('#snsWarehouseList').getByRole('button',{name:'اعتماد'})).toHaveCount(0);
  const result=await page.evaluate(()=>({cart:cart.map(row=>row.lid),request:r33Calls.find(([,args])=>args.p_action==='create')[1]}));
  expect(result.cart).toEqual(['left-in-cart']);
  expect(result.request).toMatchObject({p_source:'remote',p_target:'main',p_product:'red',p_quantity:6,p_invoice:null});
});

test('owner report nets recorded discounts and returns and opens their documents',async({page})=>{
  await boot(page,'manager');
  await page.evaluate(()=>{
    db.sales=[{id:'sale-1',branch:'main',date:today(),no:1,total:115,vat:15,cost:40,
      items:[{pid:'red',name:'علب حمرا',lineId:'l1',price:60,qty:2,cost:20}]}];
    db.returns=[{id:'return-1',branch:'main',date:today(),no:9,refId:'sale-1',type:'sale',total:50,cost:20,
      items:[{pid:'red',name:'علب حمرا',lineId:'l1',price:60,qty:1}]}];
    snsOwnerInsights();
  });
  const report=page.locator('#snsOwnerInsightsData');
  await expect(report).toContainText('30.00');
  await expect(report).toContainText('50.00');
  await report.locator('tbody summary').click();
  await report.getByRole('button',{name:'#9',exact:true}).click();
  await expect(page.locator('#modal h3')).toContainText('#9');
  await expect(page.locator('#modal')).toContainText('علب حمرا');
});

test('migration starts with the existing non-writing stock and balance preview tools',async({page})=>{
  await boot(page,'manager');
  await page.evaluate(()=>snsShopMigration());
  await page.getByRole('button',{name:'طابق أرصدة الموردين',exact:true}).click();
  await expect(page.locator('#snsPBFile')).toBeVisible();
  await expect(page.getByRole('button',{name:'معاينة',exact:true})).toBeVisible();
  expect(await page.evaluate(()=>db.suppliers.length)).toBe(0);
});
