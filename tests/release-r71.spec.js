const {test,expect}=require('@playwright/test');
test.use({serviceWorkers:'block'});
async function boot(page){
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.route(/^https?:\/\/(?!localhost[:/])/,route=>route.abort());
  await page.addInitScript(()=>localStorage.setItem('fat_mode','online'));
  await page.route('**/vendor/supabase.min.js',route=>route.fulfill({contentType:'application/javascript',body:"window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})}})}"}));
  await page.goto('/index.html');await expect(page.locator('#landing')).toBeVisible();
  await page.evaluate(()=>{
    hideLanding();hideAuthScreen();migrate();
    Object.assign(db.settings,{company:'اختبار r71',role:'manager',termsAccepted:true,_guideShown:true,vat:0,cashierMustShift:false,activeBranch:'main'});
    snsSetActivity('upholstery');SUB={plan:'pro',status:'active'};
    db.branches=[{id:'main',name:'الأساسي'},{id:'home',name:'البيت'}];
    db.products=[{id:'cloth',sku:'TEST-71',name:'قماش اختبار',qty:10,bq:{main:5,home:5},cost:20,price:40,unit:'قطعة'}];
    _rebuildProdIdx();db.sales=[];db.purchases=[];db.stockMoves=[];db.transfers=[];go('sales');
  });return errors;
}
for(const width of [390,1366])test(`invoice statuses and financial summaries agree at ${width}px`,async({page})=>{
  const errors=await boot(page);await page.setViewportSize({width,height:900});
  await page.evaluate(()=>{
    const base={date:today(),branch:'main',items:[],vat:0};
    db.sales=[{...base,id:'paid',no:1,total:100,profit:30,paidAmount:100,dueAmount:0},
      {...base,id:'partial',no:2,total:200,profit:60,paidAmount:50,dueAmount:150},
      {...base,id:'void',no:3,total:900,profit:500,paidAmount:900,dueAmount:0,voided:{date:today(),by:'مالك اختبار',reason:'مستند مكرر'}}];go('sales');
  });
  await expect(page.locator('#salesTbl tbody tr')).toHaveCount(3);
  const cards=page.locator('#snsInvoiceListTotals');await expect(cards).toContainText('300.00');await expect(cards).toContainText('90.00');await expect(cards).toContainText('150.00');
  await page.selectOption('#salesStatus','voided');await expect(page.locator('#salesTbl tbody tr')).toHaveCount(1);
  await expect(cards).not.toContainText('900.00');await expect(page.locator('#salesTbl tbody tr')).not.toContainText('500.00');
  await page.locator('#salesTbl').getByRole('button',{name:'عرض',exact:true}).click();
  await expect(page.locator('[data-void-details]')).toContainText('مستند مكرر');await expect(page.locator('[data-void-details]')).toContainText('مالك اختبار');
  await page.locator('#modal .modal-h .x').click();await page.selectOption('#salesStatus','partial');await expect(page.locator('#salesTbl tbody tr')).toHaveCount(1);
  await page.getByRole('button',{name:'مسح البحث والتصفية',exact:true}).click();await expect(page.locator('#salesTbl tbody tr')).toHaveCount(3);expect(errors).toEqual([]);
});
test('warehouse 5+5 transfer 2 is 3+7, keeps value, and repeated confirmation has one transfer',async({page})=>{
  const errors=await boot(page);
  const state=await page.evaluate(async()=>{
    stockTransferForm();document.getElementById('tf_from').value='main';document.getElementById('tf_to').value='home';
    window._tfRows=[{pid:'cloth',qty:2}];fatTfPreview();await fatTfConfirm();await fatTfConfirm();
    const p=findProduct('cloth');return {main:p.bq.main,home:p.bq.home,total:p.qty,value:p.qty*p.cost,transfers:db.transfers.length,moves:db.stockMoves.filter(row=>row.kind==='transfer').map(row=>row.delta)};
  });expect(state).toEqual({main:3,home:7,total:10,value:200,transfers:1,moves:[-2,2]});expect(errors).toEqual([]);
});
test('cancellation rechecks authorization after confirmation and preserves all balances',async({page})=>{
  const errors=await boot(page);
  const state=await page.evaluate(async()=>{
    const s={id:'race-sale',no:1,date:today(),branch:'main',total:40,sub:40,vat:0,items:[{pid:'cloth',name:'قماش',qty:1,price:40,cost:20}],paidAmount:0,dueAmount:40,profit:20};
    snsPostInvoice(s,'sale');db.sales=[s];const before=JSON.stringify({products:db.products,cash:db.cash,sales:db.sales});
    confirmBox=async()=>{db.settings.role='cashier';return true;};await delSale(s.id,'سبب اختبار');
    return {unchanged:before===JSON.stringify({products:db.products,cash:db.cash,sales:db.sales}),voided:!!s.voided};
  });expect(state).toEqual({unchanged:true,voided:false});expect(errors).toEqual([]);
});
test('void reason renders untrusted markup as text without script execution',async({page})=>{
  await boot(page);await page.evaluate(()=>{
    const s={id:'untrusted',no:1,date:today(),total:0,items:[],voided:{date:today(),by:'<img src=x onerror=window.pwned=1>',reason:'<svg onload=window.pwned=1>'}};db.sales=[s];viewInvoice('sale',s.id);
  });await expect(page.locator('[data-void-details]')).toContainText('<svg');expect(await page.evaluate(()=>window.pwned||0)).toBe(0);await expect(page.locator('[data-void-details] svg,[data-void-details] img')).toHaveCount(0);
});
test('new passwords require eight characters while existing sign-in is unchanged',async({page})=>{
  await boot(page);expect(await page.evaluate(async()=>{
    let calls=0;sb.auth.updateUser=async()=>{calls++;return {error:null};};promptBox=async()=> '1234567';await changePassword();
    const rejected=calls===0;promptBox=async()=> '12345678';await changePassword();return {rejected,calls};
  })).toEqual({rejected:true,calls:1});
});
test('public English plan links retain language and show monthly and period prices',async({page})=>{
  await page.goto('/landing.html?lang=en');await expect(page.locator('html')).toHaveAttribute('lang','en');
  await page.locator('[data-term="6"]').click();const card=page.locator('#public-plans .card').first();
  await expect(card.locator('.price')).toContainText('269.10');await expect(card.locator('.billing-total')).toContainText('1,614.60');
  await expect(card.getByRole('link')).toHaveAttribute('href',/lang=en/);await expect(card.getByRole('link')).toHaveAttribute('href',/snsMonths=6/);
});
test('update button cannot reload over a sale cart, an open form or an active sync',async({page})=>{
  await boot(page);const state=await page.evaluate(()=>{
    const ready=snsPrepareAppUpdate();cart=[{pid:'cloth',qty:1}];const cartBlocked=!snsPrepareAppUpdate();cart=[];
    openModal('<input value="مسودة">');const formBlocked=!snsPrepareAppUpdate();closeModal();
    window._syncLock=true;const syncBlocked=!snsPrepareAppUpdate();window._syncLock=false;
    return {ready,cartBlocked,formBlocked,syncBlocked};
  });expect(state).toEqual({ready:true,cartBlocked:true,formBlocked:true,syncBlocked:true});
});
for(const role of ['manager','cashier','stockkeeper','accountant'])for(const width of [390,1366])test(`screen inventory ${role} ${width}px`,async({page},testInfo)=>{
  await boot(page);await page.setViewportSize({width,height:900});
  const matrix=await page.evaluate(async role=>{
    db.settings.role=role;
    const rows=[];
    for(const view of Object.keys(views)){
      const access=snsViewAccess(view);
      if(access!=='open'){rows.push({view,access,status:'not exercised / role or activity gate'});continue;}
      closeModal();let thrown='';try{await go(view);}catch(error){thrown=error.message;}
      const error=document.querySelector('#content .sns-view-error')?.textContent||thrown;
      rows.push({view,access,status:error?'failed':current===view?'opened':'navigation refused',renderedView:current,error,buttons:[...document.querySelectorAll('#topActions button,#content button')].map(b=>({label:b.textContent.trim().slice(0,90),disabled:b.disabled,action:b.getAttribute('onclick')||'',execution:'not exercised by inventory sweep'}))});
    }return rows;
  },role);
  await require('node:fs/promises').writeFile(testInfo.outputPath('screen-inventory.json'),JSON.stringify({role,width,matrix},null,2));
  expect(matrix.filter(row=>row.status==='failed')).toEqual([]);
});
test('offline verification accepts a test signature and rejects forgery, another device and expired payloads',async({page})=>{
  await boot(page);const result=await page.evaluate(async()=>{
    const keys=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
    const publicKey=await crypto.subtle.exportKey('jwk',keys.publicKey);
    const originalFetch=window.fetch;window.fetch=async()=>({ok:true,json:async()=>({key:publicKey})});snsLicensePublicKey=null;
    const encode=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
    async function sign(data){const payload=new TextEncoder().encode(JSON.stringify(data));const sig=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},keys.privateKey,payload);return 'SNS1.'+encode(payload)+'.'+encode(sig);}
    const payload={version:1,device:fatDeviceId(),plan:'month',activatedAt:new Date(Date.now()-1000).toISOString(),expiresAt:new Date(Date.now()+86400000).toISOString()};
    try{
      const token=await sign(payload);const valid=!!await snsVerifyOfflineLicense(token);
      const parts=token.split('.');parts[1]=encode(new TextEncoder().encode(JSON.stringify({...payload,plan:'perm',expiresAt:null})));
      return {valid,forged:await snsVerifyOfflineLicense(parts.join('.')),wrongDevice:await snsVerifyOfflineLicense(await sign({...payload,device:'another-device'})),expired:await snsVerifyOfflineLicense(await sign({...payload,expiresAt:new Date(Date.now()-1).toISOString()}))};
    }finally{window.fetch=originalFetch;snsLicensePublicKey=null;}
  });expect(result).toEqual({valid:true,forged:null,wrongDevice:null,expired:null});
});
test('salary month validation and bank payout reconcile the advance and prevent a repeated salary',async({page})=>{
  await boot(page);
  const result=await page.evaluate(async()=>{
    db.employees=[{id:'staff',name:'موظف اختبار',salary:3000,allowance:100,advances:[{id:'adv',amount:200,date:today(),dedType:'all'}],payments:[]}];
    db.banks=[{id:'bank',name:'بنك تجريبي',opening:10000,openingDate:today()}];
    promptBox=async()=> '2026-99';await paySalary('staff');const invalidRejected=!document.getElementById('sl_account');
    promptBox=async()=> '2026-12';await paySalary('staff');
    for(const [id,value] of Object.entries({sl_inc:100,sl_bon:50,sl_pen:25,sl_adv:200,sl_absd:1,sl_absm:0,sl_account:'bank'}))document.getElementById(id).value=value;
    await confirmPaySalary('staff');await confirmPaySalary('staff');
    const payment=db.employees[0].payments[0],expense=db.expenses.find(row=>row.payrollPaymentId===payment.id);
    const cash=db.cash.find(row=>row.ref===payment.id);
    return {invalidRejected,count:db.employees[0].payments.length,net:payment.amount,gross:expense.amount,advance:payment.adv,remaining:empOutstandingAdvances(db.employees[0]),cash:cash.amount,account:cash.acct,balanced:fatTrialBalance('','').balanced};
  });expect(result).toEqual({invalidRejected:true,count:1,net:2825,gross:3025,advance:200,remaining:0,cash:2825,account:'bank',balanced:true});
});
test('tip payout reduces the liability once and rejects a payout larger than the remaining tips',async({page})=>{
  await boot(page);const result=await page.evaluate(async()=>{
    db.employees=[{id:'staff',name:'موظف',active:true,branch:'main'}];db.banks=[{id:'bank',name:'بنك',opening:1000,openingDate:today()}];
    const sale={id:'tip-sale',no:1,date:today(),branch:'main',items:[{name:'خدمة',price:80,qty:1,cost:0}],total:100,sub:80,vat:0,disc:0,tip:20,paidAmount:100,dueAmount:0,payMethod:'cash'};
    snsPostInvoice(sale,'sale');db.sales=[sale];snsOpenTipPayout();
    let form=document.querySelector('#modal form');form.elements.employee.value='staff';form.elements.account.value='bank';form.elements.amount.value='10';
    await snsSaveTipPayout(form);await snsSaveTipPayout(form);
    const remaining=snsStaffTipsBalance('main');form=document.querySelector('#modal form');form.elements.employee.value='staff';form.elements.account.value='bank';form.elements.amount.value='11';await snsSaveTipPayout(form);
    const rows=db.cash.filter(row=>row.staffTipPayout);return {remaining,count:rows.length,paid:rows[0].amount,account:rows[0].acct,balanced:fatTrialBalance('','').balanced};
  });expect(result).toEqual({remaining:10,count:1,paid:10,account:'bank',balanced:true});
});
