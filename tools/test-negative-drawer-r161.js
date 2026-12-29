// r161 (بيانات التقوى): الخزينة النقدية في البرنامج بالسالب (−71,920) لأن رصيد أول المدة ماتسجلش وكل الشراء وسداد الموردين بيطلع من الدرج.
// المالك بيشوف تنبيه في شاشة الخزينة وزرار بيفتح إيداع «رصيد أول المدة» كإيداع من المالك (3100)، والكاشير مايشوفش التنبيه.
const assert=require('node:assert/strict');const fs=require('node:fs/promises');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const tick=(ms=40)=>new Promise(r=>setTimeout(r,ms));
(async()=>{const pg=await createAccountingDatabase();
  for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  const day=(await pg.query('select current_date::text d')).rows[0].d;
  const A=createShopApp(pg,ids.owner,'manager');A.day(day);A.online(true);
  A.call(()=>{window.confirmBox=async()=>true;snsSetActivity('upholstery');db.cash=[{id:'o1',date:today(),type:'out',amount:5000,acct:'cash',note:'سداد لمورد'},{id:'i1',date:today(),type:'in',amount:1200,acct:'cash',note:'بيع'}];});
  const t=A.call(()=>{go('treasury');const p=document.querySelector('[data-negative-drawer]');return p?p.textContent.replace(/\s+/g,' '):null;});
  assert.ok(t&&/بالسالب/.test(t)&&/-3,800\.00|−3,800\.00|3,800\.00-/.test(t),'owner warning with the amount: '+t);
  A.call(()=>document.querySelector('[data-negative-drawer] button').click());await tick(20);
  const f=JSON.parse(JSON.stringify(A.call(()=>({offset:document.getElementById('c_offset')?.value,note:document.getElementById('c_note')?.value,title:document.querySelector('#modal h3')?.textContent}))));
  assert.deepEqual(f,{offset:'3100',note:'رصيد أول المدة',title:'إيداع'});
  A.call(()=>{closeModal();CURRENT_ROLE='cashier';db.settings.role='cashier';});
  assert.equal(A.call(()=>{try{return snsNegativeDrawerHtml();}finally{CURRENT_ROLE='manager';db.settings.role='manager';}}),'','cashier does not see it');
  A.call(()=>{db.cash.push({id:'i2',date:today(),type:'in',amount:4000,acct:'cash',note:'رصيد أول المدة'});go('treasury');});
  assert.equal(A.call(()=>!!document.querySelector('[data-negative-drawer]')),false,'gone once the drawer is not negative');
  console.log('PASS r161 negative drawer: the owner sees the warning with the amount and a button that opens an opening-cash deposit as an owner deposit (3100); the cashier does not; it goes away once the drawer is not negative');
  process.exit(0);
})().catch(e=>{console.error(e);process.exit(1);});
