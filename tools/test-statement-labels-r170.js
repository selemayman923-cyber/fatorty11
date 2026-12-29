// r170: كشف الحساب اللي بيتطبع للعميل: الرصيد الافتتاحي اسمه «رصيد أول المدة» مش كود الاستيراد، والتسوية من غير كود المرجع، والتاريخ مايتقسمش.
const assert=require('node:assert/strict');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
(async()=>{const pg=await createAccountingDatabase();const day=(await pg.query('select current_date::text d')).rows[0].d;
  const A=createShopApp(pg,ids.owner,'manager');A.day(day);A.online(false);
  const out=A.call(()=>{snsSetActivity('upholstery');db.customers=[{id:'w',name:'عبدالرحمن الباز',phone:'0110',balance:14210}];_rebuildCustIdx();
    const ch=(b,a,lines)=>({id:'w',before:{balance:b},after:{balance:a,name:'عبدالرحمن الباز'},lines});
    db.partyBalanceHistory=[{id:'pb1',kind:'customers',mode:'replace',date:'2026-11-25',ref:'1. ELTAQWA-CUSTOMERS-OPENING-20261125',changes:[ch(0,15210,[{code:'1300',debit:15210,credit:0},{code:'3350',debit:0,credit:15210}])]},
      {id:'pb2',kind:'customers',mode:'replace',date:'2026-12-27',ref:'خصم آخر السنة · C-20261227-AB12C',changes:[ch(15210,14210,[{code:'5295',debit:1000,credit:0},{code:'1300',debit:0,credit:1000}])]}];
    const rows=snsPartyStatementRows('customer',findCustomer('w')).map(r=>r.desc);statement('customer','w');
    const cell=document.querySelector('.sns-st-date');const m=document.getElementById('modal').cloneNode(true);m.querySelectorAll('.no-print').forEach(e=>e.remove());return {rows,html:m.textContent,css:[...document.querySelectorAll('style')].some(s=>/\.sns-st-date\{white-space:nowrap\}/.test(s.textContent))};});
  assert.ok(out.rows.includes('رصيد أول المدة'),JSON.stringify(out.rows));
  assert.ok(out.rows.includes('تسوية رصيد · خصم آخر السنة'),JSON.stringify(out.rows));
  const m=out.html.match(/.{0,60}(ELTAQWA-CUSTOMERS-OPENING|C-20261227-AB12C).{0,40}/);assert.equal(m&&m[0],null,'no internal codes on the printed statement');
  assert.ok(out.css,'statement dates never wrap');
  console.log('statement labels r170 OK');process.exit(0);
})().catch(e=>{console.error(e);process.exit(1);});
