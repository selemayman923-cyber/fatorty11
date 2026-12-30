// r170: السحب الكامل الاحتياطي كل 30 دقيقة بدل 10 (توفير نقل البيانات على الباقة المجانية)،
// وأي تغيير من جهاز تاني لسه بيتسحب فورًا لأن علامة التغيير بتتسأل كل دقيقة.
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
(async()=>{const pg=await createAccountingDatabase();
  for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  const day=(await pg.query('select current_date::text d')).rows[0].d;
  const A=createShopApp(pg,ids.owner,'manager');A.day(day);A.online(true);
  A.call(()=>{snsSetActivity('upholstery');db.products=[{id:'p1',name:'سوفت',unit:'متر',qty:10,bq:{main:10},cost:60,price:90}];_rebuildProdIdx();});
  await A.sync();
  const B=createShopApp(pg,ids.owner,'manager');B.day(day);B.online(true);await B.hydrateFromDatabase();B.call(()=>migrate());
  await B.evalJs('fatAutoPull(true)');
  B.call(()=>{window._snsPulls=0;const orig=pullV2;window.pullV2=async function(o){window._snsPulls++;return orig.apply(this,arguments);};});
  const pulls=()=>B.call(()=>window._snsPulls);
  const tick=async(agoMin)=>{B.call(m=>{snsAutoPullState.lastPull=0;snsAutoPullState.lastFullPull=Date.now()-m*60000;},agoMin);await B.evalJs('fatAutoPull()');};
  await tick(15);assert.equal(pulls(),0,'no full pull after 15 minutes when nothing changed');
  await tick(29);assert.equal(pulls(),0,'still none at 29 minutes');
  await tick(31);assert.equal(pulls(),1,'safety full pull after 30 minutes');
  // تغيير من جهاز تاني → يتسحب فورًا حتى لو آخر سحب كامل من دقيقة
  A.call(()=>{findProduct('p1').price=95;});await A.sync();
  await tick(1);assert.equal(pulls(),2,'a change on another device is pulled right away');
  assert.equal(B.call(()=>findProduct('p1').price),95);
  assert.deepEqual(B.errors||[],[]);console.log('pull interval r170 OK');process.exit(0);
})().catch(e=>{console.error(e);process.exit(1);});
