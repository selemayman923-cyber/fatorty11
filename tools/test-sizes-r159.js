// r159 (فحص الملابس والأحذية): «مقاسات وألوان» بتعمل صنف لكل لون ومقاس بباركود خاص ومخزون لوحده،
// والبيع بالباركود بيجيب المقاس الصح، ولو المقاس خلص البرنامج بيعرض المقاسات التانية من نفس الموديل،
// والاستبدال بمقاس تاني (مرتجع + بيع) بيظبط مخزون المقاسين والفلوس.
const assert=require('node:assert/strict');const fs=require('node:fs/promises');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const plain=v=>JSON.parse(JSON.stringify(v));const tick=(ms=40)=>new Promise(r=>setTimeout(r,ms));
(async()=>{const pg=await createAccountingDatabase();
  for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  await pg.exec(await fs.readFile('tools/fixtures/stock-reservations.sql.reference','utf8'));
  for(const f of ['sns-r75-stock-integrity.sql','sns-r76-supplier-finance.sql','sns-r117-cairo-date.sql','sns-r82-warehouse-availability.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  const day=(await pg.query('select current_date::text d')).rows[0].d;
  const A=createShopApp(pg,ids.owner,'manager');A.day(day);A.online(true);
  A.call(()=>{window.confirmBox=async()=>true;window.printThermal=()=>{};window.promptBox=async()=>'';snsSetActivity('clothing');Object.assign(db.settings,{vat:0,cashierMustShift:false});
    db.products=[{id:'tee',name:'تيشيرت قطن',cat:'تيشيرتات',unit:'قطعة',qty:0,bq:{main:0},cost:120,price:250}];db.suppliers=[{id:'s1',name:'مصنع',phone:'0120',balance:0}];
    db.customers=[{id:'c1',name:'أحمد',phone:'0100',balance:0}];_rebuildProdIdx();_rebuildCustIdx();});
  await A.evalJs('snsWaitForSync(CURRENT_ORG)');await A.sync();
  // 1) من بطاقة الصنف: لونين × 3 مقاسات = 6 أصناف
  A.call(()=>productForm('tee'));await tick(20);
  assert.ok(A.call(()=>!!document.getElementById('snsSizeGridBtn')),'clothing item form must offer sizes & colours');
  const made=plain(A.call(()=>{document.getElementById('snsSizeGridBtn').click();document.getElementById('snsSzSizes').value='M، L، XL';document.getElementById('snsSzColors').value='أبيض، أسود';snsSizeGridCount();
    const count=document.getElementById('snsSzCount').textContent;const ids=snsSizeGridCreate('tee');return {count,ids,items:ids.map(id=>{const p=findProduct(id);return [p.name,p.size,p.color,p.barcode,p.price,p.cost,p.family];})};}));
  assert.match(made.count,/هيتعمل 6 صنف/);assert.equal(made.items.length,6);
  assert.deepEqual(made.items[0].slice(0,3),['تيشيرت قطن · أبيض · M','M','أبيض']);
  const codes=made.items.map(i=>i[3]);assert.equal(new Set(codes).size,6,'every size has its own barcode');assert.ok(codes.every(c=>/^200\d{10}$/.test(c)),'13-digit in-store barcodes');
  const ean=c=>{let s=0;for(let i=0;i<12;i++)s+=(+c[i])*(i%2?3:1);return (10-s%10)%10===+c[12];};assert.ok(codes.every(ean),'valid EAN-13 check digit');
  // تكرار نفس الطلب مابيعملش أصناف تانية
  A.call(()=>{productForm('tee');});await tick(20);assert.equal(A.call(()=>{document.getElementById('snsSizeGridBtn').click();document.getElementById('snsSzSizes').value='M، L، XL';document.getElementById('snsSzColors').value='أبيض، أسود';return snsSizeGridCreate('tee');}),undefined);
  try{A.call(()=>closeModal());}catch(_){}
  await A.evalJs('snsWaitForSync(CURRENT_ORG)');await A.sync();
  // 2) شراء: 2 أبيض M و3 أبيض L
  const [wM,wL]=[made.ids[0],made.ids[1]];
  A.call(([wM,wL])=>{invoiceForm('purchase',null,'s1');invLines=[{pid:wM,qty:2,price:120},{pid:wL,qty:3,price:120}];renderInvLines();calcInv();const pm=document.getElementById('inv_pm');pm.value='cash';pm.dispatchEvent(new Event('change',{bubbles:true}));},[wM,wL]);
  await A.evalJs('saveInvoice()');try{A.call(()=>closeModal());}catch(_){}await A.evalJs('snsWaitForSync(CURRENT_ORG)');await A.sync();
  // 3) بيع بالباركود: الأبيض M
  const code=made.items[0][3];
  const s1=plain(A.call(([code,cid])=>{go('pos');cart=[];const el=document.createElement('input');el.value=code;scanBarcode(el);renderCart();const s=document.getElementById('posCustomer');s.value=cid;s.dispatchEvent(new Event('change',{bubbles:true}));
    const p=document.getElementById('posPay');p.value='cash';p.dispatchEvent(new Event('change',{bubbles:true}));const n=db.sales.length;posCheckout();try{closeModal();}catch(_){}return db.sales.length>n?{id:db.sales.at(-1).id,items:db.sales.at(-1).items.map(i=>[i.pid,i.qty])}:null;},[code,'c1']));
  assert.deepEqual(s1.items,[[wM,1]],'the barcode sells the right size');
  // 4) الأسود M مافيهوش مخزون: الضغط عليه بيعرض المقاسات التانية من نفس اللون؟ لأ — نفس الموديل ونفس اللون بس
  const bM=made.ids[3];
  const other=plain(A.call(bM=>{go('pos');cart=[];posTap(bM);const open=!!document.querySelector('#modalBg.open');const t=open?document.getElementById('modal').textContent:'';try{closeModal();}catch(_){}return {open,t:t.replace(/\s+/g,' ').slice(0,200)};},bM));
  assert.equal(/المقاس ده خلص/.test(other.t),false,'no other black size in stock, so no window');
  // الأبيض M خلص بعد بيعتين؟ لسه فيه 1. نبيع آخر واحدة، وبعدين نضغط عليه: يظهر الأبيض L
  A.call(wM=>{go('pos');cart=[{lid:uid(),pid:wM,qty:1}];renderCart();const p=document.getElementById('posPay');p.value='cash';p.dispatchEvent(new Event('change',{bubbles:true}));posCheckout();try{closeModal();}catch(_){}},wM);
  const pick=plain(A.call(([wM,wL])=>{go('pos');cart=[];posTap(wM);const t=document.getElementById('modal')?.textContent||'';const btn=document.querySelector(`#modal [data-pid="${wL}"]`);btn?.click();return {t:/المقاس ده خلص/.test(t),cart:cart.map(l=>[l.pid,l.qty])};},[wM,wL]));
  assert.deepEqual(pick,{t:true,cart:[[wL,1]]},'out-of-stock size offers the other sizes of the same model and colour');
  A.call(()=>{cart=[];renderCart();});
  // 5) الاستبدال بمقاس تاني: أحمد رجّع الأبيض M (مرتجع من الفاتورة) وخد الأبيض L
  const before=plain(A.call(([wM,wL])=>({m:findProduct(wM).qty,l:findProduct(wL).qty,cash:Math.round(cashBalance()*100)/100}),[wM,wL]));
  A.call(id=>{returnForm('sale',id);retLines.forEach(l=>l.ret=0);retLines[0].ret=1;calcRet();const rr=document.getElementById('retReason');if(rr&&rr.options?.length>1)rr.value=rr.options[1].value;},s1.id);
  const n=A.call(()=>db.returns.length);await A.evalJs('saveReturn()');try{A.call(()=>closeModal());}catch(_){}assert.ok(A.call(n=>db.returns.length>n,n),'return saved');
  A.call(([wL,cid])=>{go('pos');cart=[{lid:uid(),pid:wL,qty:1}];renderCart();const s=document.getElementById('posCustomer');s.value=cid;s.dispatchEvent(new Event('change',{bubbles:true}));const p=document.getElementById('posPay');p.value='cash';p.dispatchEvent(new Event('change',{bubbles:true}));posCheckout();try{closeModal();}catch(_){}},[wL,'c1']);
  await A.evalJs('snsWaitForSync(CURRENT_ORG)');await A.sync();
  const after=plain(A.call(([wM,wL])=>({m:findProduct(wM).qty,l:findProduct(wL).qty,cash:Math.round(cashBalance()*100)/100,bal:findCustomer('c1').balance,trial:fatTrialBalance('','').balanced}),[wM,wL]));
  assert.deepEqual({m:after.m-before.m,l:after.l-before.l,cash:Math.round((after.cash-before.cash)*100)/100,bal:after.bal,trial:after.trial},{m:1,l:-1,cash:0,bal:0,trial:true},'exchange: sizes swap, same price, no money moves');
  // 6) الكاشير مايقدرش يعمل مقاسات
  assert.equal(A.call(()=>{CURRENT_ROLE='cashier';db.settings.role='cashier';try{productForm('tee');return null;}finally{}}),null);await tick(20);
  assert.equal(A.call(()=>{const b=!!document.getElementById('snsSizeGridBtn');CURRENT_ROLE='manager';db.settings.role='manager';try{closeModal();}catch(_){}return b;}),false);
  assert.deepEqual(A.errors||[],[]);
  console.log('PASS r159 clothing sizes: one item per colour and size with its own valid barcode and stock (no duplicates on repeat), the barcode sells the right size, an empty size offers other sizes of the same model and colour, exchange to another size swaps stock with no money moving, owner only');
  process.exit(0);
})().catch(e=>{console.error(e);process.exit(1);});
