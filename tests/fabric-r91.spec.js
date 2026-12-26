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
    db.products=[{id:'m',name:'مخدة',cat:'عام',qty:50,bq:{main:50},price:500,cost:300,unit:'قطعة'}];
    window.confirmBox=async()=>true;window.__wa=[];window.waSendMsg=(phone,msg)=>window.__wa.push(msg);
    _rebuildProdIdx();_rebuildCustIdx();applyBrand();applyLang();go('pos');});
  return errors;
}
async function sell(page,{count=1,pay='credit',paid=0}={}){
  for(let i=0;i<count;i++)await page.locator('.pos-card[data-pid="m"]').click();
  await page.locator('#posCustSearch').fill('ورشة');await page.locator('.sns-finder-row').first().click();
  await page.locator('#posPay').selectOption(pay);
  if(paid)await page.locator('#posPartialPaid').fill(String(paid));
  await page.locator('#posCheckoutBtn').click();
  await expect(page.locator('#modalBg.open')).toBeVisible();
  await page.evaluate(()=>closeModal());
}
const answer=(page,amount,account='cash')=>page.evaluate(([amount,account])=>{window.promptBox=async()=>String(amount);window.fatAskAccount=async()=>account;},[amount,account]);

test('one collection over two invoices gets a numbered receipt with the amount in words, the invoices and the balance left',async({page})=>{
  const errors=await openShop(page);
  await sell(page);await sell(page);
  await answer(page,'750.5','vf');
  await page.evaluate(()=>snsSettleParty('sale','c1'));
  await expect(page.locator('#toast')).toContainText('إيصال رقم 1');
  await page.locator('#toast button').click();
  const receipt=page.locator('#modal .sns-receipt');
  await expect(receipt).toContainText('إيصال استلام نقدية');
  await expect(receipt).toContainText('ورشة الأمل');
  await expect(receipt.locator('.sns-receipt-amount')).toContainText('750.50');
  await expect(receipt.locator('.sns-receipt-words')).toHaveText('سبعمية وخمسين جنيه وخمسين قرش فقط لا غير');
  await expect(receipt).toContainText('فودافون كاش');
  await expect(receipt).toContainText('#1');
  await expect(receipt).toContainText('اتسددت');
  await expect(receipt).toContainText('باقي عليها 249.50');
  await expect(receipt.locator('.sns-credit-total')).toContainText('249.50');
  const local=await page.evaluate(()=>{const d=new Date(db.cash.find(row=>row.receiptNo===1).ts);return String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');});
  await expect(receipt.locator('.sns-receipt-no')).toContainText(local);
  await page.locator('#modal button:has-text("واتساب")').click();
  expect(await page.evaluate(()=>window.__wa.at(-1))).toContain('الرصيد المتبقي عليك: 249.50');
  await page.evaluate(()=>{closeModal();statement('customer','c1');});
  await expect(page.locator('#modal tbody').first()).toContainText('إيصال #1');
  expect(await page.evaluate(()=>[snsArabicAmountWords(2),snsArabicAmountWords(1213),snsArabicAmountWords(3005000.5)]))
    .toEqual(['اتنين جنيه فقط لا غير','ألف وميتين وتلتاشر جنيه فقط لا غير','تلاتة ملايين وخمسة آلاف جنيه وخمسين قرش فقط لا غير']);
  expect(errors).toEqual([]);
});

test('a credit invoice keeps its title after collections and shows returns, paid at sale, collected since and its receipts',async({page})=>{
  const errors=await openShop(page);
  await sell(page,{count:3});
  const id=await page.evaluate(()=>db.sales[0].id);
  await answer(page,'400');
  await page.evaluate(id=>collectInvoice('sale',id),id);
  await expect(page.locator('#toast')).toContainText('إيصال رقم 1');
  await page.evaluate(id=>returnForm('sale',id),id);
  await page.locator('#modal tbody input').first().fill('1');
  await page.locator('#modalBg.open button:has-text("تأكيد")').click();
  await expect.poll(()=>page.evaluate(()=>db.returns.length)).toBe(1);
  await page.evaluate(id=>{closeModal();viewInvoice('sale',id);},id);
  const doc=page.locator('#modal .sns-credit-doc');
  await expect(doc.locator('.sns-credit-head b')).toHaveText('فاتورة آجل');
  await expect(doc.locator('.sns-credit-row').filter({hasText:'مرتجع منها'})).toContainText('500');
  await expect(doc.locator('.sns-credit-row').filter({hasText:'المدفوع وقت البيع'})).toContainText('0.00');
  await expect(doc.locator('.sns-credit-row').filter({hasText:'اتحصّل بعد كده'})).toContainText('400');
  await expect(doc.locator('.sns-credit-due')).toContainText('600');
  await doc.locator('.sns-credit-receipts button').click();
  await expect(page.locator('#modal .sns-receipt')).toContainText('400.00');
  expect(await page.evaluate(()=>[findCustomer('c1').balance,fatTrialBalance('','').balanced])).toEqual([600,true]);
  expect(errors).toEqual([]);
});

test('the customer statement is in time order, explains part-paid invoices, filters a period with a carried balance and ages open invoices',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{
    const sale=(id,no,date,total,paid,dueDate,ts)=>{const s={id,no,date,ts,customerId:'c1',customerName:'ورشة الأمل',items:[{pid:'m',name:'مخدة',qty:1,price:total,cost:0}],
      sub:total,disc:0,vat:0,vatP:0,total,cost:0,profit:total,paidAmount:paid,dueAmount:total-paid,dueDate,payMethod:paid?'partial':'credit',branch:'main'};
      snsPostInvoice(s,'sale');db.sales.push(s);findCustomer('c1').balance+=total-paid;return s;};
    sale('a',1,'2026-09-01',1000,0,'2026-09-15','2026-09-01T09:00:00Z');
    sale('b',2,'2026-11-10',800,200,'2026-11-25','2026-11-10T09:00:00Z');
    const c=sale('c',3,'2026-12-18',300,0,addDays(today(),20),'2026-12-18T12:00:00Z');
    db.cash.push({id:'p1',date:'2026-12-18',ts:'2026-12-18T10:00:00Z',type:'in',amount:200,note:'تحصيل',ref:'a',acct:'cash',invoicePayment:{kind:'sale',number:1},
      postingLines:[snsPostingLine('1100',200),snsPostingLine('1300',-200)]});
    db.sales[0].dueAmount=800;db.sales[0].paidAmount=200;findCustomer('c1').balance-=200;
    statement('customer','c1');});
  const rows=page.locator('#modal table').first().locator('tbody tr');
  await expect(rows.nth(1)).toContainText('إجمالي 800.00');
  await expect(rows.nth(1)).toContainText('مدفوع وقتها 200.00');
  await expect(rows.nth(2)).toContainText('تحصيل فاتورة #1');
  await expect(rows.nth(3)).toContainText('فاتورة بيع #3');
  const open=page.locator('#modal .sns-st-open');
  await expect(open.locator('tbody tr')).toHaveCount(3);
  await expect(open.locator('tbody tr').first()).toContainText('متأخرة');
  await expect(open.locator('.sns-st-aging .sns-st-bad')).toContainText('800.00');
  await expect(open.locator('tfoot')).toContainText('1,700.00');
  await expect(page.locator('#modal .sns-st-sign')).toContainText('توقيع العميل');
  await page.locator('#st_from').fill('2026-12-01');
  await page.locator('#modal button:has-text("عرض الفترة")').click();
  const ranged=page.locator('#modal table').first().locator('tbody tr');
  await expect(ranged.first()).toContainText('رصيد سابق مرحّل');
  await expect(ranged.first()).toContainText('1,600.00');
  await expect(ranged).toHaveCount(3);
  await expect(ranged.last()).toContainText('1,700.00');
  await expect(page.locator('#modal .sns-st-meta')).toContainText('الفترة');
  expect(errors).toEqual([]);
});

test('the till card warns about overdue invoices and the credit limit; a manager can approve going over it, a cashier cannot',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{Object.assign(findCustomer('c1'),{balance:900,creditLimit:1000});
    db.sales.push({id:'old',no:7,date:'2026-11-01',customerId:'c1',customerName:'ورشة الأمل',items:[{pid:'m',name:'مخدة',qty:1,price:900,cost:0}],sub:900,disc:0,vat:0,vatP:0,
      total:900,cost:0,profit:900,paidAmount:0,dueAmount:900,dueDate:'2026-12-01',payMethod:'credit',branch:'main'});db.seq.sale=8;});
  await page.locator('.pos-card[data-pid="m"]').click();
  await page.locator('#posCustSearch').fill('ورشة');await page.locator('.sns-finder-row').first().click();
  await expect(page.locator('#posMemberCard .sns-pos-credit-late')).toContainText('1 فاتورة متأخرة');
  await expect(page.locator('#posMemberCard .sns-pos-credit-left')).toContainText('فاضل 100.00');
  await page.locator('#posPay').selectOption('credit');
  await page.evaluate(()=>{db.settings.role='cashier';});
  await page.locator('#posCheckoutBtn').click();
  await expect(page.locator('#toast')).toContainText('تجاوز حد الائتمان');
  expect(await page.evaluate(()=>db.sales.length)).toBe(1);
  await page.evaluate(()=>{db.settings.role='manager';});
  await page.locator('#posCheckoutBtn').click();
  await expect.poll(()=>page.evaluate(()=>db.sales.length)).toBe(2);
  expect(await page.evaluate(()=>[findCustomer('c1').balance,window._snsCreditLimitOverride])).toEqual([1400,false]);
  expect(errors).toEqual([]);
});

test('collecting an installment also prints a receipt',async({page})=>{
  const errors=await openShop(page);
  await sell(page,{count:2});
  await page.evaluate(()=>{const s=db.sales[0];s.installments=fatInstBuild(s.dueAmount,2,1,'month',today());});
  await answer(page,'500');
  await page.evaluate(()=>fatInstPay(db.sales[0].id,1));
  await expect(page.locator('#toast button')).toContainText('اطبع الإيصال #1');
  await page.locator('#toast button').click();
  await expect(page.locator('#modal .sns-receipt')).toContainText('500.00');
  await expect(page.locator('#modal .sns-receipt .sns-credit-total')).toContainText('500.00');
  expect(errors).toEqual([]);
});
