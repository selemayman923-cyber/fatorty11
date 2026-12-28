// r147 (صاحب التقوى بالصورة): «فوم بنفسجي 15 سم» فاضل منه نص لوح؛ الضغط عليه في البيع كان بيحاول يضيف 1 كامل
// فيقول «المتاح أقل من 1» ومفيش طريقة يبيع النص. دلوقتي لو المتاح أقل من واحدة بيفتح خانة الكمية بالمتاح (0.5) ويتباع عادي.
const assert=require('node:assert/strict');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const plain=v=>JSON.parse(JSON.stringify(v));
(async()=>{const pg=await createAccountingDatabase();
  for(const [actor,role] of [[ids.cashier,'cashier'],[ids.owner,'manager']]){
    const A=createShopApp(pg,actor,role);
    const r=plain(A.call(()=>{snsSetActivity('upholstery');Object.assign(db.settings,{cashierMustShift:false,activeBranch:'main'});
      db.products=[{id:'v15',name:'فوم بنفسجي 15 سم | 120×200 سم | كثافة 37',unit:'قطعة',qty:0.5,bq:{main:0.5},cost:1800,price:2370},
                   {id:'v18',name:'فوم بنفسجي 18 سم | 120×200 سم | كثافة 37',unit:'قطعة',qty:4.75,bq:{main:4.75},cost:2300,price:3000}];
      _rebuildProdIdx();go('pos');cart=[];
      posTap('v15');const q=document.getElementById('pickQty');const opened={qty:q?.value,toast:document.getElementById('toast')?.textContent||''};
      if(q)pickerConfirm();
      posTap('v18');
      return {opened,cart:cart.map(l=>[l.pid,l.qty])};}));
    assert.equal(r.opened.qty,'0.5',`${role}: the quantity box should open on the half sheet that is left`);
    assert.deepEqual(r.cart,[['v15',0.5],['v18',1]],`${role}: half sheet + a whole one`);
  }
  console.log('PASS r147 half sheet: when less than one piece is left the quantity opens on what is left and it sells; whole pieces still add one tap = one piece');
  process.exit(0);
})().catch(e=>{console.error(e);process.exit(1);});
