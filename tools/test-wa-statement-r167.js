// r167: نص كشف الحساب على واتساب: الإيصال الواحد سطر واحد، مفيش سطور صفر، الرصيد السابق، والرصيد السالب = «رصيد مقدم ليك» مش «مستحق عليك: -».
const assert=require('node:assert/strict');const fs=require('node:fs/promises');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
(async()=>{const pg=await createAccountingDatabase();
  const day=(await pg.query('select current_date::text d')).rows[0].d;
  const A=createShopApp(pg,ids.owner,'manager');A.day(day);A.online(false);
  A.call(()=>{snsSetActivity('upholstery');db.settings.company='التقوى';db.customers=[{id:'w',name:'ورشة الأمل',phone:'01100000001',balance:0}];_rebuildCustIdx();});
  const fake=(rows,bal)=>A.call(([rows,bal])=>{window._snsRowsOrig=window._snsRowsOrig||snsPartyStatementRows;window.snsPartyStatementRows=()=>rows;const c=findCustomer('w');c.balance=bal;return snsStatementWaText(c);},[rows,bal]);
  const d='2026-12-24';
  const t1=fake([{date:'2026-12-20',desc:'فاتورة بيع #10',debit:5000,credit:0},{date:'2026-12-21',desc:'فاتورة بيع #11',debit:1000,credit:0},{date:'2026-12-22',desc:'فاتورة بيع #12',debit:2000,credit:0},{date:'2026-12-23',desc:'فاتورة بيع #13',debit:3000,credit:0},{date:'2026-12-23',desc:'فاتورة بيع #14',debit:4000,credit:0},{date:'2026-12-23',desc:'فاتورة بيع #15',debit:500,credit:0},
    {date:d,desc:'تحصيل فاتورة #34 · إيصال #13',debit:0,credit:6000},{date:d,desc:'تحصيل فاتورة #44 · إيصال #13',debit:0,credit:500},{date:d,desc:'فاتورة بيع #84 · مسددة عند الإصدار',debit:0,credit:0},{date:'2026-12-25',desc:'فاتورة بيع #96',debit:1500,credit:0}],10500);
  assert.match(t1,/تحصيل · إيصال #13 \(فواتير #34، #44\): −6,500/,'one line per receipt');
  assert.doesNotMatch(t1,/[\s+−-]0\.00 ج/,'no zero lines');assert.doesNotMatch(t1,/مسددة عند الإصدار/);
  assert.match(t1,/الرصيد قبل كده: 6,000/,'previous balance makes the shown lines add up');assert.match(t1,/المستحق عليك: 10,500/);
  const t2=fake([{date:d,desc:'تحصيل من ورشة الأمل · إيصال #11',debit:0,credit:12559},{date:d,desc:'فاتورة بيع #65',debit:960,credit:0}],-11599);
  assert.match(t2,/ليك عندنا رصيد مقدم: 11,599/);assert.doesNotMatch(t2,/المستحق عليك/);assert.doesNotMatch(t2,/الرصيد قبل كده/,'all movements shown → no previous line');
  const t3=fake([{date:d,desc:'فاتورة بيع #84 · مسددة عند الإصدار',debit:0,credit:0}],0);
  assert.match(t3,/حسابك خالص/);assert.doesNotMatch(t3,/آخر الحركات/);
  assert.deepEqual(A.errors||[],[]);console.log('wa statement r167 OK');process.exit(0);
})().catch(e=>{console.error(e);process.exit(1);});
