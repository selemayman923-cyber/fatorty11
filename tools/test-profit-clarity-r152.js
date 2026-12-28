// r152 (صاحب التقوى سأل: الربح بيتحسب بالأجل ولا من غيره؟ وليه الأجل أكبر من الربح؟)
// في «فواتير البيع»: الربح بيتقسم «ربح الفواتير المدفوعة» و«ربح الفواتير اللي عليها آجل»، ومكتوب إنه محسوب على البيع كله
// قبل المرتجعات والمصاريف، وتنبيه بعدد السطور اللي من غير تكلفة (بتكبّر الربح) وزرار «حط التكلفة» لكل صنف.
const assert=require('node:assert/strict');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const plain=v=>JSON.parse(JSON.stringify(v));
(async()=>{const pg=await createAccountingDatabase();const A=createShopApp(pg,ids.owner,'manager');
  const r=plain(A.call(()=>{snsSetActivity('upholstery');
    db.products=[{id:'a',name:'فوم أصفر',unit:'قطعة',qty:5,bq:{main:5},cost:400,price:500},{id:'b',name:'غرا من غير تكلفة',unit:'كيلو',qty:5,bq:{main:5},cost:0,price:70}];
    db.customers=[{id:'w',name:'ورشة',phone:'011',balance:570}];
    const d=today();
    db.sales=[{id:'s1',no:1,date:d,ts:d+'T10:00:00Z',customerId:'',customerName:'',items:[{pid:'a',name:'فوم أصفر',qty:1,price:500,cost:400}],sub:500,disc:0,vat:0,total:500,paidAmount:500,dueAmount:0,payMethod:'cash',profit:100,branch:'main'},
              {id:'s2',no:2,date:d,ts:d+'T11:00:00Z',customerId:'w',customerName:'ورشة',items:[{pid:'a',name:'فوم أصفر',qty:1,price:500,cost:400},{pid:'b',name:'غرا من غير تكلفة',qty:1,price:70,cost:0}],sub:570,disc:0,vat:0,total:570,paidAmount:0,dueAmount:570,payMethod:'credit',profit:170,branch:'main'}];
    _rebuildProdIdx();_rebuildCustIdx();go('sales');
    const box=document.getElementById('snsInvoiceListTotals');const text=box?.textContent.replace(/\s+/g,' ')||'';
    const warn=document.querySelector('[data-no-cost]');let list='',fix=null;
    if(warn){warn.click();list=document.getElementById('modal')?.textContent.replace(/\s+/g,' ')||'';const b=document.querySelector('[data-set-cost]');fix=b?.dataset.setCost||null;
      let opened=null;const pf=window.productForm;window.productForm=id=>{opened=id;};b?.click();window.productForm=pf;fix=opened;}
    return {text,warn:!!warn,list,fix};}));
  assert.match(r.text,/ربح الفواتير المدفوعة\s*100/,'profit of paid invoices');
  assert.match(r.text,/ربح الفواتير اللي عليها آجل\s*170/,'profit of invoices still owed');
  assert.match(r.text,/كاش وآجل/);assert.match(r.text,/قبل المرتجعات والمصاريف/);
  assert.ok(r.warn,'no warning for lines without cost');assert.match(r.text,/1 سطر من غير تكلفة/);
  assert.match(r.list,/غرا من غير تكلفة/);assert.equal(r.fix,'b','«حط التكلفة» must open that item');
  // targets: a month after an almost empty month shows «—», not 507996%
  const t=plain(A.call(()=>{const d=today();const prev=new Date(d);prev.setMonth(prev.getMonth()-1);const pm=prev.toISOString().slice(0,7)+'-10';
    db.sales.push({id:'s0',no:3,date:pm,ts:pm+'T10:00:00Z',items:[{pid:'a',qty:1,price:1,cost:0}],sub:1,disc:0,vat:0,total:1,paidAmount:1,dueAmount:0,payMethod:'cash',profit:1,branch:'main'});
    go('targets');return document.getElementById('content').textContent;}));
  assert.ok(!/\d{4,}%/.test(t),'targets still shows a huge growth percentage');
  const code=A.call(()=>snsShortOperator('EMP-7566c7a4-1b2c-4d5e-8f90-123456abcdef'));
  assert.equal(code,'كود ABCDEF','long employee code shown short');
  console.log('PASS r152 profit clarity: paid vs still-owed profit, says it covers cash and credit before returns and expenses, warns about lines without cost with a fix button');
  process.exit(0);
})().catch(e=>{console.error(e);process.exit(1);});
