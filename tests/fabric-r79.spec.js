const { test, expect } = require('@playwright/test');
test.use({ serviceWorkers: 'block' });

async function openShop(page){
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.route(/^https?:\/\/(?!localhost[:/])/,route=>route.abort());
  await page.addInitScript(()=>{localStorage.setItem('fat_mode','online');localStorage.setItem('fat_nav_nudged','1');});
  await page.route('**/vendor/supabase.min.js',route=>route.fulfill({contentType:'application/javascript',
    body:"window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})}})};"}));
  await page.goto('/index.html');
  await expect(page.locator('#landing')).toBeVisible();
  await page.evaluate(()=>{
    hideLanding();hideAuthScreen();migrate();snsSetActivity('upholstery');
    Object.assign(db.settings,{company:'أقمشة',role:'manager',cashierMustShift:false,termsAccepted:true,_guideShown:true,activeBranch:'main'});
    db.branches=[{id:'main',name:'المحل'},{id:'home',name:'مخزن البيت'}];SUB={plan:'pro',status:'active'};
    db.products=[
      {id:'a',name:'قطيفة كحلي',cat:'أقمشة',qty:40,bq:{home:40},price:150,cost:90,unit:'متر',upholstery:{kind:'fabric',roll:'R1'}},
      {id:'b',name:'شانيليا بيج',cat:'أقمشة',qty:25,bq:{},price:120,cost:70,unit:'متر',upholstery:{kind:'fabric',roll:'R2'}},
      {id:'c',name:'جلد بني',cat:'أقمشة',qty:0,bq:{main:0},price:200,cost:130,unit:'متر',upholstery:{kind:'fabric',roll:'R3'}}];
    window.confirmBox=async()=>true;_rebuildProdIdx();
  });
  return errors;
}

test('POS shows which warehouse holds stock instead of a blank out-of-stock card',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>go('pos'));
  await expect(page.locator('.pos-card[data-pid="a"]')).toContainText('مخزن البيت 40');
  await expect(page.locator('.pos-card[data-pid="a"]')).toHaveClass(/sns-elsewhere/);
  await expect(page.locator('.pos-card[data-pid="c"]')).toHaveClass(/\bout\b/);
  await expect(page.locator('#snsPosWhereSelect')).toHaveValue('main');
  await page.locator('.pos-card[data-pid="a"]').click();
  await expect(page.locator('#modal')).toContainText('مخزن البيت · 40');
  await page.getByRole('button',{name:'🛒 بيع من المخزن ده'}).click();
  expect(await page.evaluate(()=>db.settings.activeBranch)).toBe('home');
  await expect(page.locator('#up_pick_mode')).toBeVisible();
  expect(await page.evaluate(()=>({qty:findProduct('a').qty,moves:db.stockMoves.length}))).toEqual({qty:40,moves:0});
  expect(errors).toEqual([]);
});

test('unassigned stock is placed on a warehouse without changing totals or posting value',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{go('products');snsShowOwnerStock(findProduct('b'));});
  await page.locator('#modal [data-stuck-stock] select').selectOption('home');
  await page.getByRole('button',{name:'سجّلها على المخزن ده'}).click();
  expect(await page.evaluate(()=>({p:[findProduct('b').qty,findProduct('b').bq],moves:db.stockMoves.length,stuck:snsStuckStock(findProduct('b'))})))
    .toEqual({p:[25,{home:25}],moves:0,stuck:0});
  expect(errors).toEqual([]);
});

test('existing goods are added to the home warehouse without a purchase invoice',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{go('products');productForm('c');});
  await page.getByRole('button',{name:/إضافة رصيد لمخزن/}).click();
  const form=page.locator('#modal form[data-add-stock]');
  await form.locator('select[name="warehouse"]').selectOption('home');
  await form.locator('input[name="qty"]').fill('12.5');
  await form.getByRole('button',{name:'إضافة الرصيد'}).click();
  expect(await page.evaluate(()=>{const p=findProduct('c'),m=db.stockMoves.at(-1);
    return {qty:p.qty,bq:p.bq,kind:m.kind,branch:m.branch,lines:m.postingLines.map(l=>[l.code,l.debit,l.credit]),purchases:db.purchases.length,cash:db.cash.length};}))
    .toEqual({qty:12.5,bq:{main:0,home:12.5},kind:'opening',branch:'home',lines:[['1400',1625,0],['3350',0,1625]],purchases:0,cash:0});
  expect(errors).toEqual([]);
});

test('bulk warehouse entry creates new rolls with generated codes and adds to existing items once',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{go('products');snsBulkStock();});
  await page.locator('#snsBulkWarehouse').selectOption('home');
  const row=page.locator('#modal .sns-bulk-new').first();
  await row.locator('[data-f="name"]').fill('كتان رمادي');
  await row.locator('[data-f="qty"]').fill('30');
  await row.locator('[data-f="cost"]').fill('50');
  await row.locator('[data-f="price"]').fill('85');
  await page.locator('#modal tr[data-bulk="a"] input').fill('5');
  await page.locator('#snsBulkSave').click();
  await expect(page.locator('#modalBg')).not.toHaveClass(/open/);
  expect(await page.evaluate(()=>{const n=db.products.find(p=>p.name==='كتان رمادي');
    return {n:[n.qty,n.bq,n.upholstery.kind,n.upholstery.roll,n.unit],a:[findProduct('a').qty,findProduct('a').bq],moves:db.stockMoves.map(m=>[m.kind,m.branch])};}))
    .toEqual({n:[30,{main:0,home:30},'fabric','T-0001','متر'],a:[45,{home:45}],moves:[['opening','home'],['opening','home']]});
  expect(errors).toEqual([]);
});

test('fabric roll code is optional and generated; wallet sales default to a wallet account',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{db.banks=[{id:'bank1',name:'بنك مصر',accountType:'bank',opening:0},{id:'w1',name:'فودافون كاش',accountType:'wallet',opening:0}];
    go('products');productForm('','fabric','أقمشة');});
  await page.locator('#f_name').fill('توب بدون كود');
  await page.locator('#f_price').fill('100');
  await page.locator('#up_widthCm').fill('140');
  await page.getByRole('button',{name:'حفظ',exact:true}).click();
  expect(await page.evaluate(()=>{const p=db.products.find(x=>x.name==='توب بدون كود');return [p.upholstery.roll,p.upholstery.widthCm];})).toEqual(['T-0001',140]);
  expect(await page.evaluate(()=>[fatDefaultPayAcct('wallet'),fatDefaultPayAcct('card'),fatDefaultPayAcct()])).toEqual(['w1','bank1','bank1']);
  expect(errors).toEqual([]);
});

test('supplier keeps InstaPay details and flags payment-method suppliers',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{db.suppliers=[{id:'s1',name:'مورد',phone:'010',balance:0},{id:'s2',name:'انستا باي',phone:'',balance:0}];go('suppliers');partyForm('supplier','s1');});
  await page.locator('#p_pay_instapay').fill('shop@instapay');
  await page.getByRole('button',{name:'حفظ',exact:true}).click();
  expect(await page.evaluate(()=>findSupplier('s1').payInfo)).toEqual({instapay:'shop@instapay'});
  await page.evaluate(()=>{closeModal();go('suppliers');});
  await expect(page.locator('[data-payment-supplier]')).toContainText('انستا باي');
  await page.evaluate(()=>statement('supplier','s1'));
  await expect(page.locator('[data-supplier-pay-info]')).toContainText('shop@instapay');
  expect(errors).toEqual([]);
});
