// r164: تقرير الشهر للأقمشة والإسفنج للمالك: المبيعات والمرتجع والربح لكل قسم، أكتر الأصناف، عائلات الفوم، أكبر الورش شراءً وآجلاً، والفضلات.
const assert=require('node:assert/strict');const fs=require('node:fs/promises');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const plain=v=>JSON.parse(JSON.stringify(v));
(async()=>{const pg=await createAccountingDatabase();
  for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  const day=(await pg.query('select current_date::text d')).rows[0].d;const ym=day.slice(0,7);
  const A=createShopApp(pg,ids.owner,'manager');A.day(day);A.online(true);
  A.call(([day,ym])=>{window.confirmBox=async()=>true;snsSetActivity('upholstery');Object.assign(db.settings,{vat:0,company:'التقوى'});
    db.products=[{id:'f1',name:'فوم أصفر / ليموني 5 سم | 120×200 سم | كثافة 22',cat:'فوم',unit:'قطعة',qty:10,bq:{main:10},cost:400,price:455},
      {id:'f2',name:'فوم أصفر / ليموني 3.5 سم | 120×200 سم | كثافة 22',cat:'فوم',unit:'قطعة',qty:10,bq:{main:10},cost:300,price:350},
      {id:'sf',name:'سوفت',cat:'أقمشة',unit:'متر',qty:100,bq:{main:100},cost:68,price:90},{id:'ds',name:'دبوس 12×80',cat:'إكسسوارات',unit:'قطعة',qty:500,bq:{main:500},cost:0,price:2},
      {id:'r7',name:'كتان رمادي',cat:'أقمشة',unit:'متر',qty:1.5,bq:{main:1.5},cost:60,price:110,upholstery:{kind:'fabric',roll:'R-7',remnantAt:2}}];
    db.customers=[{id:'w',name:'ورشة الأمل',phone:'0110',balance:3000},{id:'z',name:'ورشة النور',phone:'0111',balance:500}];
    const prevMonth=(()=>{const [y,m]=ym.split('-').map(Number);return new Date(Date.UTC(y,m-2,15)).toISOString().slice(0,10);})();
    db.sales=[{id:'s1',no:1,date:day,customerId:'w',total:1260,vat:0,items:[{pid:'f1',name:'فوم أصفر / ليموني 5 سم | 120×200 سم | كثافة 22',qty:2,price:455,cost:400},{pid:'f2',name:'فوم أصفر / ليموني 3.5 سم | 120×200 سم | كثافة 22',qty:1,price:350,cost:300}]},
      {id:'s2',no:2,date:day,customerId:'z',total:450,vat:0,discount:0,items:[{pid:'sf',name:'سوفت',qty:5,price:90,cost:68}]},
      {id:'s3',no:3,date:day,total:40,vat:0,items:[{pid:'ds',name:'دبوس 12×80',qty:20,price:2,cost:0}]},
      {id:'s4',no:4,date:day,total:99,vat:0,voided:{reason:'x'},items:[{pid:'sf',name:'سوفت',qty:1,price:99,cost:68}]},
      {id:'s0',no:5,date:prevMonth,customerId:'w',total:900,vat:0,items:[{pid:'sf',name:'سوفت',qty:10,price:90,cost:68}]}];
    db.returns=[{id:'r1',type:'sale',date:day,partyId:'z',total:90,vat:0,items:[{pid:'sf',name:'سوفت',qty:1,price:90,cost:68}]}];_rebuildProdIdx();_rebuildCustIdx();},[day,ym]);
  const m=plain(A.call(()=>snsFabricMonth()));
  assert.equal(m.count,3,'voided and other months left out');assert.equal(m.sales,1750);assert.equal(m.returns,90);assert.equal(m.net,1660);
  assert.equal(m.profit,2*55+50+5*22-22,'profit = (910-800)+(350-300)+(450-340) − returned 22, dabous without cost excluded');assert.equal(m.noCost,1);
  assert.deepEqual(m.cats.map(c=>[c.key,c.rev,c.profit]),[['فوم',1260,160],['أقمشة',360,88],['إكسسوارات',40,0]]);
  assert.equal(m.top[0].name,'فوم أصفر / ليموني 5 سم | 120×200 سم | كثافة 22');assert.deepEqual(m.fams.map(f=>[f.name,f.qty,f.rev]),[['فوم أصفر / ليموني',3,1260]]);
  assert.equal(A.call(()=>snsFamilyName(null,'الذهبيه وزن (198كجم)')),'الذهبيه وزن');assert.equal(A.call(()=>snsFamilyName(null,'فوم روز / أسود 8 ملي')),'فوم روز / أسود');
  assert.deepEqual(m.buyers.map(b=>[b.name,b.value]),[['ورشة الأمل',1260],['ورشة النور',360]]);assert.deepEqual(m.owing.map(b=>b.name),['ورشة الأمل','ورشة النور']);
  assert.deepEqual(m.remnants.map(x=>[x.roll,x.qty]),[['R-7',1.5]]);assert.equal(m.metres,5,'metres sold this month');
  const html=A.call(()=>{snsFabricMonthModal();return document.querySelector('[data-month-report]')?.textContent||'';});assert.match(html,/ورشة الأمل/);assert.match(html,/فوم أصفر/);assert.match(html,/R-7/);
  const txt=A.call(()=>snsFabricMonthText(snsFabricMonth()));assert.match(txt,/الربح/);assert.match(txt,/أكبر الورش شراءً/);
  A.call(()=>{CURRENT_ROLE='cashier';db.settings.role='cashier';});assert.equal(A.call(()=>{closeModal();document.getElementById('modal').innerHTML='';snsFabricMonthModal();return !!document.querySelector('#modalBg.open [data-month-report]');}),false,'cashier cannot open it');
  assert.deepEqual(A.errors||[],[]);console.log('fabric month r164 OK');process.exit(0);
})().catch(e=>{console.error(e);process.exit(1);});
