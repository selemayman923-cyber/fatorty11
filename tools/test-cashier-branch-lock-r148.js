// r148 (قرار المالك «شوف الأفضل»): كاشير مش مربوط بمخزن كان يقدر يغيّر «البيع من» لمخزن البيت ويبيع منه.
// دلوقتي الكاشير بيبيع من الفرع الرئيسي بس (أول مخزن اتعمل). لو الصنف في مخزن تاني يبعت «طلب تحويل». المالك زي ما هو.
const assert=require('node:assert/strict');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const plain=v=>JSON.parse(JSON.stringify(v));
(async()=>{const pg=await createAccountingDatabase();
  const seed=app=>app.call(()=>{snsSetActivity('upholstery');db.settings.cashierMustShift=false;
    db.branches=[{id:'mxbe8s57-37tl6',name:'مخزن البيت'},{id:'mwnlftgu-1tp7l',name:'الفرع الرئيسي'}];migrate();
    db.products=[{id:'a',name:'فوم في البيت بس',unit:'قطعة',qty:3,bq:{'mxbe8s57-37tl6':3},cost:1,price:2},{id:'b',name:'فوم في الرئيسي',unit:'قطعة',qty:2,bq:{'mwnlftgu-1tp7l':2},cost:1,price:2}];
    _rebuildProdIdx();});
  const C=createShopApp(pg,ids.cashier,'cashier');seed(C);
  const c=plain(C.call(()=>{db.settings.activeBranch='mxbe8s57-37tl6';snsPickDeviceBranch();const start=activeBranch();
    go('pos');snsRenderPosWarehouse();const bar=document.getElementById('snsPosWhere');const hasSelect=!!document.getElementById('snsPosWhereSelect');
    snsSellFrom('mxbe8s57-37tl6');const afterSellFrom=activeBranch();
    switchBranch('mxbe8s57-37tl6');const afterSwitch=activeBranch();
    cart=[];posTap('a');const where=(document.getElementById('modal')?.textContent||'');const request=!!document.querySelector('[data-request-transfer]');try{closeModal();}catch(_){}
    posTap('b');return {start,barText:bar?.textContent||'',hasSelect,afterSellFrom,afterSwitch,cart:cart.map(l=>l.pid),request,sellHere:/بيع من المخزن ده/.test(where)};}));
  assert.equal(c.start,'mwnlftgu-1tp7l','cashier must open on the main branch even if settings say home');
  assert.equal(c.hasSelect,false,'cashier must not get the «sell from» list');assert.match(c.barText,/الفرع الرئيسي/);
  assert.equal(c.afterSellFrom,'mwnlftgu-1tp7l','«sell from» must not move the cashier');
  assert.equal(c.afterSwitch,'mwnlftgu-1tp7l','switching warehouse must not move the cashier');
  assert.ok(c.request&&!c.sellHere,'item only at home: cashier gets «request a transfer», not «sell from this warehouse»');
  assert.deepEqual(c.cart,['b'],'items in the main branch still sell');
  const A=createShopApp(pg,ids.owner,'manager');seed(A);
  const a=plain(A.call(()=>{go('pos');switchBranch('mxbe8s57-37tl6');return {now:activeBranch(),select:!!document.getElementById('snsPosWhereSelect')};}));
  assert.equal(a.now,'mxbe8s57-37tl6','the owner can still switch');
  console.log('PASS r148 cashier locked to the main branch (opens there, no sell-from list, switching refused, transfer request offered); owner unchanged');
  process.exit(0);
})().catch(e=>{console.error(e);process.exit(1);});
