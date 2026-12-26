// r132 (فحص المرحلة 1، عيب 2): «توثيق المطورين» (كود وإنجليزي) كانت بتظهر في قايمة النظام والكاشير يقدر يفتحها.
// دلوقتي: لصاحب الحساب بس. الكاشير والمحاسب مايشوفوهاش ولو فتحوها بالاسم بترجعهم.
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
(async()=>{const pg=await createAccountingDatabase();const apps=[];try{
  for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  const day=(await pg.query('select current_date::text d')).rows[0].d;
  const A=createShopApp(pg,ids.owner,'manager');apps.push(A);A.day(day);A.online(true);
  A.call(()=>{snsSetActivity('upholstery');db.branches=[{id:'main',name:'الرئيسي'}];db.settings.activeBranch='main';});await A.sync();
  const look=app=>JSON.parse(JSON.stringify(app.call(()=>{go('devDocs');const opened=current==='devDocs';renderNav();
    const inNav=!!document.querySelector('[data-view="devDocs"],[onclick*="devDocs"]');return {opened,canView:canView('devDocs'),inNav};})));
  assert.deepEqual(look(A),{opened:true,canView:true,inNav:look(A).inNav},'owner keeps it');
  for(const [uid,role] of [[ids.cashier,'cashier'],[ids.accountant,'accountant']]){
    const K=createShopApp(pg,uid,role);apps.push(K);K.day(day);K.online(true);await K.evalJs('pullV2()');
    const r=look(K);assert.equal(r.canView,false,role+' cannot view');assert.equal(r.opened,false,role+' is sent back');assert.equal(r.inNav,false,role+' does not see it in the menu');}
  console.log('PASS the developer docs screen is for the account owner only: the cashier and the accountant cannot open it or see it in the menu');
}finally{for(const a of apps)try{a.close();}catch(_){} await pg.close();}process.exit(0);})().catch(e=>{console.error(e);process.exit(1);});
