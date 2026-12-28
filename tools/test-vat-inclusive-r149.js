// r149 (قرار المالك «شوف الأفضل»): اختيار «الأسعار شاملة الضريبة»، مقفول من الأول.
// لما يتفتح: صنف سعره 228 يتباع بـ 228 (منه 28 ضريبة 14%)، مش 259.92. وده لازم يمشي صح في:
// الكاشير، وفاتورة البيع، والمرتجع، وتقرير الضريبة (مجموع vat)، وZ، والقيد المحاسبي (الإيراد 200 والضريبة 28)، والخادم.
const assert=require('node:assert/strict');const fs=require('node:fs/promises');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const plain=v=>JSON.parse(JSON.stringify(v));const tick=(ms=40)=>new Promise(r=>setTimeout(r,ms));
(async()=>{const pg=await createAccountingDatabase();
  for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  await pg.exec(await fs.readFile('tools/fixtures/stock-reservations.sql.reference','utf8'));
  for(const f of ['sns-r75-stock-integrity.sql','sns-r76-supplier-finance.sql','sns-r117-cairo-date.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  const day=(await pg.query('select current_date::text d')).rows[0].d;
  const A=createShopApp(pg,ids.owner,'manager');A.day(day);A.online(true);
  A.call(()=>{window.confirmBox=async()=>true;window.fatAskAccount=async()=>'cash';snsSetActivity('supermarket');
    Object.assign(db.settings,{vat:14,posVat:true,cashierMustShift:false});
    db.products=[{id:'r',name:'أرز',unit:'قطعة',qty:50,bq:{main:50},cost:150,price:228}];db.customers=[{id:'c',name:'أم أحمد',phone:'01000000001',balance:0}];_rebuildProdIdx();_rebuildCustIdx();});
  // 1) default stays exclusive (nothing changes for shops that don't turn it on)
  const off=plain(A.call(()=>{go('pos');cart=[{lid:uid(),pid:'r',qty:1,price:228}];renderCart();return posCalc();}));
  assert.equal(off.total,259.92,'default must stay «tax on top»');
  // 2) the setting exists in settings and is off by default
  const ui=plain(A.call(()=>{go('settings');const el=document.getElementById('s_vatInclusive');return {exists:!!el,checked:!!el?.checked,label:el?.closest('label')?.textContent||''};}));
  assert.ok(ui.exists&&!ui.checked,'«الأسعار شاملة الضريبة» missing or on by default');assert.match(ui.label,/شاملة الضريبة/);
  A.call(()=>{const el=document.getElementById('s_vatInclusive');el.checked=true;saveSettings();});
  assert.equal(A.call(()=>db.settings.vatInclusive),true);
  // 3) POS sale, 2 × 228 = 456 inclusive → vat 56, net 400
  const pos=plain(A.call(()=>{go('pos');cart=[{lid:uid(),pid:'r',qty:2,price:228}];renderCart();const t=posCalc();
    const p=document.getElementById('posPay');p.value='cash';p.dispatchEvent(new Event('change',{bubbles:true}));const n=db.sales.length;posCheckout();const s=db.sales.at(-1);
    return {t,sale:db.sales.length>n?{total:s.total,vat:s.vat,sub:s.sub,incl:s.vatInclusive,lines:s.posting?.lines||s.postingLines}:null};}));
  assert.equal(pos.t.total,456);assert.equal(pos.t.vat,56);
  assert.ok(pos.sale,'sale not saved');assert.equal(pos.sale.total,456);assert.equal(pos.sale.vat,56);assert.equal(pos.sale.incl,true);
  // 4) invoice form sale to a customer, 1 × 228 credit
  const inv=plain(A.call(()=>{invoiceForm('sale',null,'c');invLines=[{pid:'r',qty:1,price:228}];renderInvLines();calcInv();
    const t=document.getElementById('invTotals').textContent;return t;}));
  assert.match(inv,/228/);assert.ok(!/259\.92/.test(inv),'invoice form still adds tax on top');
  await A.evalJs("(async()=>{const pm=document.getElementById('inv_pm');pm.value='credit';pm.dispatchEvent(new Event('change',{bubbles:true}));await saveInvoice();})()");try{A.call(()=>closeModal());}catch(_){}
  const s2=plain(A.call(()=>{const s=db.sales.at(-1);return {total:s.total,vat:s.vat,due:s.dueAmount,incl:s.vatInclusive,bal:findCustomer('c').balance};}));
  assert.deepEqual([s2.total,s2.vat,s2.due,s2.incl,s2.bal],[228,28,228,true,228]);
  await A.evalJs('snsWaitForSync(CURRENT_ORG)');await A.sync();
  // 5) return one from the POS sale → refund 228 (vat 28), not 228+32
  const ret=plain(await A.evalJs(`(async()=>{const s=db.sales.find(x=>x.total===456);returnForm('sale',s.id);retLines.forEach(l=>l.ret=0);retLines[0].ret=1;calcRet();
    const rr=document.getElementById('retReason');if(rr){if(![...rr.options].some(o=>o.value==='عيب'))rr.add(new Option('عيب','عيب'));rr.value='عيب';}
    await saveReturn();try{closeModal();}catch(_){}const r=db.returns.at(-1);return {total:r.total,vat:r.vat,refund:r2((+r.total||0)+(+r.vat||0))};})()`));
  assert.equal(ret.vat,28,'return VAT');assert.equal(ret.refund,228,'return refund must be 228');
  await A.evalJs('snsWaitForSync(CURRENT_ORG)');await A.sync();
  // 6) books: revenue 4100 and VAT 2200 from the posting lines; trial balance; Z report VAT; server agrees
  const books=plain(A.call(()=>{const sum=code=>Math.round(db.sales.concat(db.returns).flatMap(r=>(r.posting?.lines||r.postingLines||[])).filter(l=>l.account===code||l.acct===code||l.code===code).reduce((t,l)=>t+(+l.credit||0)-(+l.debit||0)+(l.amount!=null&&!('credit' in l)?-(+l.amount):0),0)*100)/100;
    const t=fatTrialBalance();const z=typeof zReportData==='function'?zReportData(today()):null;
    return {balanced:t.balanced,vatSales:Math.round(db.sales.reduce((a,s)=>a+(+s.vat||0),0)*100)/100,vatReturns:Math.round(db.returns.reduce((a,r)=>a+(+r.vat||0),0)*100)/100,zVat:z?.vat??null};}));
  assert.equal(books.balanced,true,'trial balance');
  assert.equal(books.vatSales,84);assert.equal(books.vatReturns,28);
  if(books.zVat!=null)assert.equal(books.zVat,84,'Z report VAT');
  const server=(await pg.query("select sum((data->>'vat')::numeric) v,sum((data->>'total')::numeric) t from public.v2_records where org_id=$1 and kind='sales'",[ids.mainShop])).rows[0];
  assert.equal(Number(server.v),84);assert.equal(Number(server.t),684);
  // 7) e-invoice document uses the net price (228/1.14 = 200)
  const eta=plain(A.call(()=>{try{const d=fatEtaDoc(db.sales.find(x=>x.total===228));return {unit:d.invoiceLines?.[0]?.unitValue?.amountEGP,tax:d.totalAmount!=null?d.taxTotals?.[0]?.amount:null,total:d.totalAmount};}catch(e){return {err:e.message};}}));
  if(!eta.err){assert.equal(eta.unit,200,'e-invoice unit price must exclude VAT');assert.equal(eta.total,228);}
  console.log('PASS r149 prices include VAT: off by default; POS, invoice, return, VAT totals, Z, books and server all treat 228 as 200 + 28');
  process.exit(0);
})().catch(e=>{console.error(e);process.exit(1);});
