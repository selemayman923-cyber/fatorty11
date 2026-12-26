const { test, expect } = require('@playwright/test');
test.use({ serviceWorkers: 'block', timezoneId: 'Africa/Cairo' });

// r114 — قرار صاحب المحل: خانات الأرقام تقبل الأرقام العربي وتحوّلها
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









const shop=()=>{db.products=[{id:'r1',name:'قطيفة ملكي',cat:'أقمشة',unit:'متر',qty:60,bq:{main:60},cost:80,price:140,upholstery:{kind:'fabric',roll:'T-7',color:'كحلي'}},
  {id:'gl',name:'غرا تنجيد',cat:'إكسسوارات',unit:'قطعة',qty:40,bq:{main:40},cost:45,price:70}];_rebuildProdIdx();go('pos');};
async function fabric(page,mode){await page.locator('.pos-card[data-pid="r1"]').click();await page.locator('#up_pick_mode').selectOption(mode);
  const f=page.locator('#up_pick_amount');await f.focus();return f;}

test('arabic digits typed in the centimetre box sell exactly 3.5 m',async({page})=>{
  const errors=await openShop(page);await page.evaluate(shop);
  const f=await fabric(page,'fabric_cm');
  await page.keyboard.type('٣٥٠');
  await expect(f).toHaveValue('350');
  await expect(page.locator('#up_pick_add')).toBeEnabled();
  await page.locator('#up_pick_add').click();
  await page.evaluate(()=>posCheckout());
  await expect.poll(()=>page.evaluate(()=>db.sales.length)).toBe(1);
  expect(await page.evaluate(()=>[db.sales[0].items[0].qty,findProduct('r1').qty])).toEqual([3.5,56.5]);
  expect(errors).toEqual([]);
});

test('the arabic decimal mark, a comma, mixed digits and backspace all give the right number',async({page})=>{
  const errors=await openShop(page);await page.evaluate(shop);
  const f=await fabric(page,'fabric_cm');
  const typed=async(keys,expected)=>{await f.fill('');await f.focus();
    for(const k of keys)k==='⌫'?await page.keyboard.press('Backspace'):await page.keyboard.type(k);
    expect(await f.inputValue(),keys.join('')).toBe(expected);};
  await typed(['١','٫','٥'],'1.5');
  await typed(['3',',','5'],'3.5');
  await typed(['٢','5','٠'],'250');
  await typed(['٣','٥','٩','⌫','٠'],'350');
  await typed(['1',',','0','0','0'],'1000'); // comma + exactly three digits = thousands
  await typed(['٤','5','.','٥'],'45.5');
  expect(errors).toEqual([]);
});

test('pasting arabic numbers converts them, pasting letters changes nothing',async({page})=>{
  const errors=await openShop(page);await page.evaluate(shop);
  const f=await fabric(page,'fabric_cm');
  const paste=text=>f.evaluate((el,text)=>{const dt=new DataTransfer();dt.setData('text/plain',text);
    el.dispatchEvent(new InputEvent('beforeinput',{inputType:'insertFromPaste',dataTransfer:dt,bubbles:true,cancelable:true}));},text);
  await paste('١٬٢٥٠');await expect(f).toHaveValue('1250');
  await f.fill('');await paste('٣٫٢٥');await expect(f).toHaveValue('3.25');
  await f.fill('');await paste('١٢٣abc');await expect(f).toHaveValue('');
  await expect(page.locator('#up_pick_add')).toBeDisabled();
  expect(errors).toEqual([]);
});

test('arabic digits work in the payment and phone boxes too',async({page})=>{
  const errors=await openShop(page);await page.evaluate(shop);
  await page.locator('.pos-card[data-pid="gl"]').click();
  await page.locator('#posPay').selectOption('partial');
  const paid=page.locator('#posPartialPaid');await paid.focus();await page.keyboard.type('٥٠');
  await expect(paid).toHaveValue('50');
  expect(await page.evaluate(()=>snsNormalizeNumberText('١٬٠٠٠٫٥'))).toBe('1000.5');
  await page.evaluate(()=>{closeModal();partyForm('customer');});
  const phone=page.locator('#modal input[type=tel], #modal #p_phone').first();
  await phone.focus();await page.keyboard.type('٠١٠٠١٢٣٤٥٦٧');
  await expect(phone).toHaveValue('01001234567');
  expect(errors).toEqual([]);
});

test("a past day's closing report keeps what was collected that day after the workshop pays later",async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{db.customers=[{id:'w1',name:'ورشة الأمل',phone:'011',balance:0}];_rebuildCustIdx();});
  await page.evaluate(shop);
  // day 1: 3 m on credit (420), and a 70 cash sale
  await page.locator('.pos-card[data-pid="r1"]').click();
  await page.locator('#up_pick_mode').selectOption('fabric_cm');await page.locator('#up_pick_amount').fill('300');await page.locator('#up_pick_add').click();
  await page.locator('#posCustSearch').fill('ورشة');await page.locator('.sns-finder-row').first().click();
  await page.locator('#posPay').selectOption('credit');await page.locator('#posCheckoutBtn').click();
  await expect(page.locator('#modal .sns-credit-doc')).toBeVisible();await page.evaluate(()=>closeModal());
  await page.locator('.pos-card[data-pid="gl"]').click();await page.evaluate(()=>posCheckout());
  await expect.poll(()=>page.evaluate(()=>db.sales.length)).toBe(2);
  const day1=await page.evaluate(()=>db.sales[0].date);
  const z=async()=>page.evaluate(d=>{window._zDate=d;go('zreport');const t=document.getElementById('content').innerText;
    const pick=label=>{const m=t.match(new RegExp(label+'\\s*([\\d,]+\\.\\d\\d)'));return m?m[1]:null;};return {collected:pick('المحصّل فعليًا'),credit:pick('آجل اليوم'),sales:pick('إجمالي المبيعات')};},day1);
  const before=await z();
  expect(before).toEqual({collected:'70.00',credit:'420.00',sales:'490.00'});
  // later the workshop pays everything (moved to the next day so it is clearly another day)
  await page.evaluate(()=>{window.promptBox=async()=>'420';window.fatAskAccount=async()=>'cash';});
  await page.evaluate(()=>snsSettleParty('sale','w1'));
  await expect.poll(()=>page.evaluate(()=>findCustomer('w1').balance)).toBe(0);
  await page.evaluate(d=>{const next=new Date(d+'T12:00:00');next.setDate(next.getDate()+1);const n=next.toISOString().slice(0,10);
    for(const m of db.cash)if(m.invoicePayment||/تحصيل/.test(m.desc||m.note||''))m.date=n;},day1);
  expect(await z()).toEqual(before);
  expect(errors).toEqual([]);
});

test('debt ageing nets a workshop credit so its total equals its balance and statement',async({page})=>{
  const errors=await openShop(page);
  const rows=await page.evaluate(()=>{const ago=k=>{const d=new Date(today()+'T12:00:00');d.setDate(d.getDate()-k);return d.toISOString().slice(0,10);};
    db.customers=[{id:'w1',name:'ورشة الأمل',phone:'011',balance:160.9},{id:'w2',name:'ورشة النور',phone:'012',balance:-50}];_rebuildCustIdx();
    db.sales=[{id:'a',no:1,date:ago(45),customerId:'w1',customerName:'ورشة الأمل',items:[],total:61,dueAmount:61,payMethod:'credit',branch:'main'},
      {id:'b',no:2,date:ago(3),customerId:'w1',customerName:'ورشة الأمل',items:[],total:100,dueAmount:100,payMethod:'credit',branch:'main'},
      {id:'c',no:3,date:ago(5),customerId:'w2',customerName:'ورشة النور',items:[],total:20,dueAmount:20,payMethod:'credit',branch:'main'}];
    return fatAgingRows('cust').map(r=>({name:r.name,b:r.b,total:r.total}));});
  // the 0.10 credit comes off the oldest (31-60) debt; the workshop that is owed money is not listed as owing
  expect(rows).toEqual([{name:'ورشة الأمل',b:[100,60.9,0,0],total:160.9}]);
  expect(errors).toEqual([]);
});

test('an exported spreadsheet cannot run a formula hidden in an item name; numbers stay numbers',async({page})=>{
  const errors=await openShop(page);
  const text=await page.evaluate(async()=>{let blob=null;const orig=URL.createObjectURL;URL.createObjectURL=b=>{blob=b;return 'blob:x';};
    downloadCSV('t.csv',[['اسم','رقم','سالب'],['=HYPERLINK("http://evil","x")',5,'-3'],['+cmd|calc','@SUM(A1)','-12.5']]);URL.createObjectURL=orig;return (await blob.text()).replace(/^\ufeff/,'');});
  const lines=text.split('\r\n');
  expect(lines[1]).toBe(`"'=HYPERLINK(""http://evil"",""x"")",5,-3`);
  expect(lines[2]).toBe(`'+cmd|calc,'@SUM(A1),-12.5`);
  const excel=await page.evaluate(async()=>{let blob=null;const orig=URL.createObjectURL;URL.createObjectURL=b=>{blob=b;return 'blob:x';};
    exportToExcel([{name:'=cmd|"/c calc"!A1',balance:-50}],'t');URL.createObjectURL=orig;return (await blob.text()).replace(/^\ufeff/,'').split('\n')[1];});
  expect(excel).toBe(`"'=cmd|""/c calc""!A1",-50`);
  expect(errors).toEqual([]);
});

test('restoring a tampered backup is refused and nothing on the device changes',async({page})=>{
  const errors=await openShop(page);
  const res=await page.evaluate(async()=>{const wait=ms=>new Promise(r=>setTimeout(r,ms));CURRENT_ORG='empty-shop';CURRENT_UID='owner-x';CURRENT_ROLE='manager';db.settings.role='manager';
    const out={};
    for(const [name,file] of Object.entries({
      warehouses:{sales:[],customers:[],products:[{id:'p',name:'قطيفة',qty:10,bq:{main:3},price:1,cost:1}]},
      negative:{sales:[],customers:[],products:[{id:'p',name:'إسفنج',qty:0,bq:{main:-2,home:2},price:1,cost:1}]},
      noLines:{sales:[{id:'s',no:7,date:'2026-12-01',total:500}],customers:[],products:[]},
      good:{sales:[{id:'s',no:7,date:'2026-12-01',total:70,items:[{pid:'p',qty:1,price:70}]}],customers:[],products:[{id:'p',name:'غرا',qty:5,bq:{main:3,home:2},price:70,cost:45}]}})){
      for(const k of ['sales','purchases','products','customers','suppliers','cash','expenses','returns','stockMoves','journal','quotes','heldSales','transfers'])db[k]=[];
      _rebuildProdIdx();_rebuildCustIdx();try{localStorage.clear();}catch(_){}document.getElementById('toast').textContent='';
      restoreFullBackup({files:[new File([JSON.stringify(file)],'b.json')]});await wait(500);
      out[name]={products:db.products.length,sales:db.sales.length,toast:document.getElementById('toast').textContent};}
    return out;});
  for(const k of ['warehouses','negative','noLines']){expect(res[k].products+res[k].sales,k).toBe(0);expect(res[k].toast,k).toContain('مش متسقة');}
  expect(res.warehouses.toast).toContain('قطيفة');expect(res.noLines.toast).toContain('#7');
  expect([res.good.products,res.good.sales]).toEqual([1,1]);
  expect(errors).toEqual([]);
});

test('the sale screen can be used by keyboard and a screen reader names every control',async({page})=>{
  const errors=await openShop(page);await page.evaluate(shop);
  await page.locator('.pos-card[data-pid="gl"]').click();
  const unnamed=await page.evaluate(()=>[...document.querySelectorAll('#snsPosCart button, #snsPosCart input:not([type=hidden]), #snsPosCart select')].filter(e=>e.offsetParent).filter(e=>{
    const own=(e.getAttribute('aria-label')||'').trim();const text=(e.textContent||'').replace(/[\u{1F300}-\u{1FAFF}\u2600-\u27BF\uFE0F−+×✏️📝]/gu,'').trim();
    const lab=e.id&&document.querySelector('label[for="'+CSS.escape(e.id)+'"]');return !own&&!text&&!lab&&!e.closest('label')&&!e.getAttribute('aria-labelledby')&&!e.placeholder;}).map(e=>e.tagName+'#'+e.id));
  expect(unnamed).toEqual([]);
  await expect(page.getByRole('button',{name:'زوّد الكمية'})).toBeVisible();
  await expect(page.getByRole('button',{name:'احذف غرا تنجيد'})).toBeVisible();
  await expect(page.getByRole('spinbutton',{name:'قيمة الخصم'})).toBeVisible();
  await page.locator('#posSearch').focus();await page.keyboard.press('F9');
  await expect.poll(()=>page.evaluate(()=>db.sales.length)).toBe(1);
  expect(errors).toEqual([]);
});

test('every paper that leaves the shop carries the same numbers as the screen and the books',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{db.customers=[{id:'w1',name:'ورشة الأمل',phone:'01100000000',balance:0}];_rebuildCustIdx();
    db.products=[{id:'r1',name:'قطيفة ملكي',cat:'أقمشة',unit:'متر',qty:60,bq:{main:60},cost:80,price:140,upholstery:{kind:'fabric',roll:'T-7',color:'كحلي'}},
      {id:'rb',name:'فوم ريبوند ك70',cat:'إسفنج',qty:3,bq:{main:3},price:5000,cost:3000,upholstery:{kind:'foam',density:70}},
      {id:'gl',name:'غرا تنجيد',cat:'إكسسوارات',unit:'قطعة',qty:40,bq:{main:40},cost:45,price:70}];_rebuildProdIdx();go('pos');});
  // 3.5 m velvet (490) + foam 190×120×20 at 5000 minus 100 (2180) + glue (70) = 2740, 740 paid now, 2000 on credit
  await page.locator('.pos-card[data-pid="r1"]').click();await page.locator('#up_pick_mode').selectOption('fabric_cm');await page.locator('#up_pick_amount').fill('350');await page.locator('#up_pick_add').click();
  await page.evaluate(()=>posTap('rb'));await page.locator('#up_pick_mode').selectOption('size');await page.locator('#up_pick_length_unit').selectOption('cm');
  await page.locator('#up_pick_width').fill('120');await page.locator('#up_pick_length').fill('190');await page.locator('#up_pick_height').fill('20');
  await page.locator('#up_pick_disc_type').selectOption('amount');await page.locator('#up_pick_discount').fill('100');await page.locator('#up_pick_add').click();
  await page.locator('.pos-card[data-pid="gl"]').click();
  await page.locator('#posCustSearch').fill('ورشة');await page.locator('.sns-finder-row').first().click();
  await page.locator('#posPay').selectOption('partial');await page.locator('#posPartialPaid').fill('740');
  await expect(page.locator('#posFinalTotal')).toContainText('2,740.00');
  await page.locator('#posCheckoutBtn').click();
  await expect.poll(()=>page.evaluate(()=>db.sales.length)).toBe(1);
  await page.evaluate(()=>closeModal());
  const books=await page.evaluate(()=>{const s=db.sales[0];return {total:s.total,paid:s.paidAmount,due:s.dueAmount,bal:findCustomer('w1').balance};});
  expect(books).toEqual({total:2740,paid:740,due:2000,bal:2000});
  const papers=await page.evaluate(async()=>{const s=db.sales[0];const out={};
    window.__printed=[];printThermal('sale',s.id);out.thermal=window.__printed.join('').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ');
    viewInvoice('sale',s.id);await new Promise(r=>setTimeout(r,100));out.a4=document.getElementById('modal').innerText;closeModal();
    statement('customer','w1');await new Promise(r=>setTimeout(r,150));out.statement=document.getElementById('modal').innerText;closeModal();
    window.__wa=[];fatWaCustStatement('w1');out.waStatement=(window.__wa||[]).join('\n');
    window.__wa=[];eodWaReport(today());out.waDay=(window.__wa||[]).join('\n');
    let blob=null;const orig=URL.createObjectURL;URL.createObjectURL=b=>{blob=b;return 'blob:x';};exportCustomersCSV();URL.createObjectURL=orig;out.csv=blob?await blob.text():'';
    return out;});
  for(const [name,amounts] of Object.entries({thermal:['2,740.00','740.00','2,000.00','490.00','2,180.00'],a4:['2,740.00','740.00','2,000.00'],
    statement:['2,740.00','740.00','2,000.00'],waStatement:['2,000.00'],waDay:['2,740.00']}))
    for(const a of amounts)expect(papers[name],`${name} should show ${a}`).toContain(a);
  expect(papers.csv.split(/\r?\n/).find(l=>l.includes('ورشة الأمل'))).toContain('2000');
  expect(errors).toEqual([]);
});

test('deleting a held sale asks first, and saying no keeps it',async({page})=>{
  const errors=await openShop(page);await page.evaluate(shop);
  await page.locator('.pos-card[data-pid="gl"]').click();
  await page.evaluate(()=>holdSale());
  await expect.poll(()=>page.evaluate(()=>db.heldSales.length)).toBe(1);
  const asked=await page.evaluate(async()=>{let q='';window.confirmBox=async m=>{q=m;return false;};await deleteHeld(db.heldSales[0].id);return q;});
  expect(asked).toContain('المعلّقة');
  expect(await page.evaluate(()=>db.heldSales.length)).toBe(1);
  await page.evaluate(async()=>{window.confirmBox=async()=>true;await deleteHeld(db.heldSales[0].id);});
  expect(await page.evaluate(()=>db.heldSales.length)).toBe(0);
  expect(errors).toEqual([]);
});

for(const dark of [false,true])test(`on a phone every cart button is at least 44px and the line still fits (${dark?'dark':'light'})`,async({page})=>{
  await page.setViewportSize({width:390,height:844});
  const errors=await openShop(page);await page.evaluate(shop);
  if(dark)await page.evaluate(()=>document.body.classList.add('dark'));
  await page.locator('.pos-card[data-pid="gl"]').click();
  const r=await page.evaluate(()=>{const row=document.querySelector('#cartItems .cart-row');const btns=[...row.querySelectorAll('.qstep>button')];
    return {small:btns.filter(b=>b.getBoundingClientRect().height<44||b.getBoundingClientRect().width<44).length,
      fits:btns.every(b=>b.getBoundingClientRect().right<=row.getBoundingClientRect().right+1&&b.getBoundingClientRect().left>=row.getBoundingClientRect().left-1),
      oneLine:new Set(btns.map(b=>Math.round(b.getBoundingClientRect().top))).size===1};});
  expect(r).toEqual({small:0,fits:true,oneLine:true});
  await page.locator('#cartItems').scrollIntoViewIfNeeded();
  await page.screenshot({path:`test-results/r114-cart-390-${dark?'dark':'light'}.png`});
  expect(errors).toEqual([]);
});
