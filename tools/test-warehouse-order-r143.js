// r143: warehouses come from the server in random order (ELTAQWA: «مخزن البيت» before «الفرع الرئيسي»).
// 1) The list is kept in the order the warehouses were created, so the main one is first everywhere,
//    and «all warehouses» mode deducts from the main warehouse, not whichever the server sent first.
// 2) A new or reinstalled device opens on the main warehouse, not on whatever the owner was viewing when settings last synced;
//    a choice made on this device is remembered for this device.
const assert=require('node:assert/strict');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
(async()=>{const pg=await createAccountingDatabase();
  const A=createShopApp(pg,ids.owner,'manager');
  // the ids are made by uid(): the first part is the creation time
  const r=JSON.parse(JSON.stringify(A.call(()=>{
    db.branches=[{id:'mxbe8s57-37tl6',name:'مخزن البيت'},{id:'mwnlftgu-1tp7l',name:'الفرع الرئيسي'}];
    db.settings.activeBranch='__ALL__';migrate();
    const order=db.branches.map(b=>b.name),cur=fatCurBranch();
    // settings that came from the server say the owner was looking at the home warehouse
    localStorage.removeItem('sns_active_branch:'+CURRENT_ORG);
    db.settings.activeBranch='mxbe8s57-37tl6';snsPickDeviceBranch();const fresh=activeBranch();
    switchBranch('mxbe8s57-37tl6');db.settings.activeBranch='mwnlftgu-1tp7l';snsPickDeviceBranch();const remembered=activeBranch();
    localStorage.setItem('sns_active_branch:'+CURRENT_ORG,'gone-warehouse');db.settings.activeBranch='mxbe8s57-37tl6';snsPickDeviceBranch();const stale=activeBranch();
    return {order,cur,fresh,remembered,stale,
};})));
  assert.deepEqual(r.order,['الفرع الرئيسي','مخزن البيت'],'warehouses not in creation order');
  assert.equal(r.cur,'mwnlftgu-1tp7l','«all warehouses» mode must deduct from the main warehouse');
  assert.equal(r.fresh,'mwnlftgu-1tp7l','a new device must open on the main warehouse');
  assert.equal(r.remembered,'mxbe8s57-37tl6','this device\'s own choice must be remembered');
  assert.equal(r.stale,'mwnlftgu-1tp7l','a remembered warehouse that no longer exists falls back to the main one');
  const html=require('node:fs').readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
  const body=name=>{const i=html.indexOf('async function '+name+'(');return html.slice(i,html.indexOf('\n}\n',i));};
  assert.match(body('load'),/migrate\(\); snsPickDeviceBranch\(\);/,'opening the shop must pick the device warehouse');
  assert.match(body('pullV2'),/snsPickDeviceBranch\(\)/,'reloading from the cloud must pick the device warehouse');
  // a cashier tied to a warehouse keeps it
  const t=A.call(()=>{window._fatMyBranch='mxbe8s57-37tl6';localStorage.removeItem('sns_active_branch:'+CURRENT_ORG);db.settings.activeBranch='mwnlftgu-1tp7l';snsPickDeviceBranch();const v=activeBranch();window._fatMyBranch=null;return v;});
  assert.equal(t,'mxbe8s57-37tl6','a cashier tied to a warehouse stays on it');
  console.log('PASS r143 warehouses in creation order; new devices open on the main warehouse; each device remembers its own choice');
  process.exit(0);
})().catch(e=>{console.error(e);process.exit(1);});
