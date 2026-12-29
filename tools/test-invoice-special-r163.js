// r163: سعر الورشة الخاص كان شغال في شاشة البيع بس — في «فاتورة بيع» الكاملة كان بيطلع السعر العادي.
// دلوقتي: لما تختار الورشة في الفاتورة، الأصناف اللي ليها سعر خاص بتاخده، ولو غيّرت العميل بيرجع للعادي، والسعر اللي اتكتب بإيدك مابيتلمسش.
const assert=require('node:assert/strict');const fs=require('node:fs/promises');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const plain=v=>JSON.parse(JSON.stringify(v));
(async()=>{const pg=await createAccountingDatabase();
  for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  await pg.exec(await fs.readFile('tools/fixtures/stock-reservations.sql.reference','utf8'));
  for(const f of ['sns-r75-stock-integrity.sql','sns-r76-supplier-finance.sql','sns-r117-cairo-date.sql','sns-r82-warehouse-availability.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  const day=(await pg.query('select current_date::text d')).rows[0].d;
  const A=createShopApp(pg,ids.owner,'manager');A.day(day);A.online(true);
  A.call(()=>{window.confirmBox=async()=>true;window.printThermal=()=>{};snsSetActivity('upholstery');Object.assign(db.settings,{vat:0,cashierMustShift:false});
    db.products=[{id:'sf',name:'سوفت',unit:'متر',qty:100,bq:{main:100},cost:68,price:90},{id:'gl',name:'غرا',unit:'كيلو',qty:50,bq:{main:50},cost:40,price:70}];
    db.customers=[{id:'w',name:'ورشة الأمل',phone:'01100000001',balance:0,prices:{sf:82}},{id:'z',name:'ورشة النور',phone:'01100000002',balance:0}];_rebuildProdIdx();_rebuildCustIdx();});
  await A.evalJs('snsWaitForSync(CURRENT_ORG)');await A.sync();
  const r=plain(A.call(()=>{invoiceForm('sale');const pick=name=>{const s=document.getElementById('inv_party_search');s.value=name;invPartyPick(name);};
    pick('ورشة الأمل');setLineProduct(0,'sf');addInvLine();setLineProduct(1,'gl');const a=invLines.map(l=>l.price);
    pick('ورشة النور');const b=invLines.map(l=>l.price);pick('ورشة الأمل');const c=invLines.map(l=>l.price);
    invLines[0].price=80;pick('ورشة النور');const d=invLines.map(l=>l.price);pick('ورشة الأمل');
    return {a,b,c,d,toast:document.getElementById('toast').textContent};}));
  assert.deepEqual(r.a,[82,70],'special price for the workshop, normal for the rest');assert.deepEqual(r.b,[90,70],'back to normal for another customer');
  assert.deepEqual(r.c,[82,70]);assert.deepEqual(r.d,[80,70],'a price typed by hand is kept');
  // حفظ الفاتورة بالسعر الخاص
  A.call(()=>{invLines[0].price=82;invLines[0].qty=2;renderInvLines();calcInv();const pm=document.getElementById('inv_pm');if(pm){pm.value='credit';pm.dispatchEvent(new Event('change',{bubbles:true}));}});
  await A.evalJs('saveInvoice()');try{A.call(()=>closeModal());}catch(_){}
  const s=plain(A.call(()=>{const s=db.sales.at(-1);return {items:s.items.map(i=>[i.pid,i.qty,i.price]),total:s.total,cust:s.customerId,keys:Object.keys(s.items[0])};}));
  assert.deepEqual(s.items,[['sf',2,82],['gl',1,70]]);assert.equal(s.total,234);assert.equal(s.cust,'w');assert.ok(!s.keys.includes('_sp'),'no helper fields on the saved lines');
  await A.evalJs('snsWaitForSync(CURRENT_ORG)');await A.sync();
  // فاتورة شراء مابتتأثرش
  const pu=plain(A.call(()=>{closeModal();invoiceForm('purchase');setLineProduct(0,'sf');return invLines[0].price;}));assert.equal(pu,68);
  assert.deepEqual(A.errors||[],[]);
  console.log('PASS r163 invoice special price: the full sale invoice uses the workshop special price, goes back to normal for other customers, keeps a typed price, saves it; purchases unaffected');
  process.exit(0);
})().catch(e=>{console.error(e);process.exit(1);});
