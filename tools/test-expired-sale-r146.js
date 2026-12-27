// r146 (supermarket/pharmacy day): an expired item was sold with no warning at all.
// Now: the cashier can't add it (tap or barcode) and is told to ask the manager; the manager is asked first and can go ahead.
const assert=require('node:assert/strict');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const plain=v=>JSON.parse(JSON.stringify(v));
(async()=>{const pg=await createAccountingDatabase();
  const seed=app=>app.call(()=>{snsSetActivity('supermarket');db.settings.cashierMustShift=false;
    db.products=[{id:'old',name:'زبادي',barcode:'6221000000035',unit:'قطعة',qty:10,bq:{main:10},cost:5,price:8,expiry:'2020-01-01'},
                 {id:'ok',name:'لبن',barcode:'6221000000028',unit:'قطعة',qty:10,bq:{main:10},cost:5,price:8,expiry:'2099-01-01'}];_rebuildProdIdx();go('pos');cart=[];});
  const C=createShopApp(pg,ids.cashier,'cashier');seed(C);
  const c=plain(C.call(()=>{const asked=[];window.confirmBox=async m=>{asked.push(m);return true;};
    posTap('old');const tap=cart.length;const t1=document.getElementById('toast')?.textContent||'';
    const el=document.createElement('input');el.value='6221000000035';scanBarcode(el);const scan=cart.length;
    posTap('ok');return {tap,scan,after:cart.map(l=>l.pid),t1,asked:asked.length};}));
  assert.equal(c.tap,0,'cashier added an expired item by tapping');
  assert.equal(c.scan,0,'cashier added an expired item by barcode');
  assert.match(c.t1,/منتهي الصلاحية/);assert.match(c.t1,/المدير|صاحب المحل/);
  assert.deepEqual(c.after,['ok'],'a good item must still be added');
  const A=createShopApp(pg,ids.owner,'manager');seed(A);
  const no=await A.evalJs("(async()=>{const asked=[];window.confirmBox=async m=>{asked.push(m);return false;};posTap('old');await new Promise(r=>setTimeout(r,20));return {n:cart.length,asked:asked.length,text:asked[0]||''};})()");
  assert.equal(no.n,0,'manager said no, item must not be added');assert.equal(no.asked,1);assert.match(no.text,/منتهي الصلاحية/);
  const yes=await A.evalJs("(async()=>{const asked=[];window.confirmBox=async m=>{asked.push(m);return true;};cart=[];posTap('old');await new Promise(r=>setTimeout(r,20));return {lines:cart.map(l=>[l.pid,l.qty]),asked:asked.length};})()");
  assert.deepEqual(plain(yes.lines),[['old',1]],'manager said yes, item added once');assert.equal(yes.asked,1,'asked only once');
  console.log('PASS r146 expired items: cashier blocked (tap and barcode) and told to ask the manager; manager asked once and can go ahead');
  process.exit(0);
})().catch(e=>{console.error(e);process.exit(1);});
