// r150 (قرار المالك «الاتنين»): المخازن «احترافي» مش زي الفروع.
// 1) المخزن يتعلّم «تخزين بس»: مايظهرش في «البيع من»، وماينفعش يتفتح عليه الكاشير/البيع.
// 2) صنف موجود في مخزن التخزين بس: «حوّل منه لهنا» وبعد التحويل الصنف يتضاف للفاتورة على طول (مفيش «بيع من المخزن ده»).
// 3) شاشة أرصدة المخازن: إذن تحويل يتطبع لكل تحويل (من، إلى، الأصناف، الكميات، توقيع المسلّم والمستلم).
// المحل اللي ماعلّمش أي مخزن «تخزين بس» شغال زي الأول.
const assert=require('node:assert/strict');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const plain=v=>JSON.parse(JSON.stringify(v));const tick=(ms=60)=>new Promise(r=>setTimeout(r,ms));
(async()=>{const pg=await createAccountingDatabase();
  const A=createShopApp(pg,ids.owner,'manager');
  A.call(()=>{window.confirmBox=async()=>true;snsSetActivity('upholstery');db.settings.cashierMustShift=false;
    db.branches=[{id:'mwnlftgu-1tp7l',name:'الفرع الرئيسي'},{id:'mxbe8s57-37tl6',name:'مخزن البيت'}];migrate();db.settings.activeBranch='mwnlftgu-1tp7l';
    db.products=[{id:'h',name:'فوم في البيت بس',unit:'قطعة',qty:5,bq:{'mxbe8s57-37tl6':5},cost:100,price:150}];_rebuildProdIdx();});
  // before: the home warehouse is a normal one (sell-from shows it) — shops that don't opt in are unchanged
  const before=plain(A.call(()=>{go('pos');snsRenderPosWarehouse();return [...document.querySelectorAll('#snsPosWhereSelect option')].map(o=>o.textContent);}));
  assert.deepEqual(before,['الفرع الرئيسي','مخزن البيت']);
  // 1) mark it storage only from the warehouse form
  const form=plain(A.call(()=>{branchForm('mxbe8s57-37tl6');const box=document.getElementById('b_storage');const label=box?.closest('label')?.textContent||'';if(box)box.checked=true;saveBranch('mxbe8s57-37tl6');
    return {exists:!!box,label,storage:db.branches.find(b=>b.id==='mxbe8s57-37tl6').storage};}));
  assert.ok(form.exists,'no «storage only» option in the warehouse form');assert.match(form.label,/تخزين/);assert.equal(form.storage,true);
  const pos=plain(A.call(()=>{go('pos');snsRenderPosWarehouse();const opts=[...document.querySelectorAll('#snsPosWhereSelect option')].map(o=>o.textContent);
    switchBranch('mxbe8s57-37tl6');go('pos');return {opts,bar:document.getElementById('snsPosWhere')?.textContent||'',active:activeBranch()};}));
  assert.ok(!pos.opts.includes('مخزن البيت'),'a storage warehouse must not be a «sell from» choice');
  assert.equal(pos.active,'mwnlftgu-1tp7l','opening the sales screen on a storage warehouse must move to a selling branch');
  // 2) item only in storage: transfer here, then it lands in the cart
  const where=plain(A.call(()=>{cart=[];posTap('h');const m=document.getElementById('modal').textContent;return {sellThere:/بيع من المخزن ده/.test(m),bring:!!document.querySelector('[onclick^="snsBringStock"]')};}));
  assert.equal(where.sellThere,false,'«sell from this warehouse» must not be offered for a storage warehouse');assert.ok(where.bring,'«transfer here» missing');
  A.call(()=>{document.querySelector('[onclick^="snsBringStock"]').click();});await tick();
  const moved=plain(await A.evalJs(`(async()=>{const q=[...document.querySelectorAll('#snsTransferBody input[type=number],#modal input[type=number]')][0];q.value='2';q.dispatchEvent(new Event('input',{bubbles:true}));
    await fatTfConfirm();await new Promise(r=>setTimeout(r,80));const p=findProduct('h');return {bq:p.bq,cart:cart.map(l=>[l.pid,l.qty]),view:current,transfers:(db.transfers||[]).length};})()`));
  assert.deepEqual(moved.bq,{'mxbe8s57-37tl6':3,'mwnlftgu-1tp7l':2},'2 moved to the branch');
  assert.equal(moved.transfers,1);assert.deepEqual(moved.cart,[['h',1]],'after the transfer the item must be added to the invoice');
  // 3) printable transfer note from the warehouse balances screen
  const note=plain(A.call(()=>{window._bqTab='log';go('branchStock');const btn=document.querySelector('[data-print-transfer]');const has=!!btn;if(btn)btn.click();
    const area=document.getElementById('printArea')?.textContent||'';return {has,area,cls:document.getElementById('modal').className};}));
  assert.ok(note.has,'no print button for the transfer');
  for(const want of ['إذن تحويل','مخزن البيت','الفرع الرئيسي','فوم في البيت بس','توقيع المسلّم','توقيع المستلم'])assert.ok(note.area.includes(want),'transfer note missing: '+want);
  assert.match(note.cls,/sns-invoice-preview/);
  console.log('PASS r150 warehouses: storage-only option; not a sell-from choice; transfer here then into the invoice; printable transfer note; unchanged for shops that do not opt in');
  process.exit(0);
})().catch(e=>{console.error(e);process.exit(1);});
