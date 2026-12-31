// r176: ١) الدرج بالسالب بيظهر في لوحة المالك (كان في الخزينة بس، وعند التقوى فضل −86 ألف أسبوع من غير ما حد يشوفه)
// ٢) فلتر «📵 من غير رقم» في العملاء: اللي عليهم فلوس ومالهمش رقم، عشان يتبعتلهم كشف الحساب واتساب
// ٣) ملصقات الأسعار في محل قطع الغيار عليها رقم القطعة و«يركب على»
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
(async()=>{const pg=await createAccountingDatabase();
  for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  const day=(await pg.query('select current_date::text d')).rows[0].d;
  const A=createShopApp(pg,ids.owner,'manager');A.day(day);A.online(true);
  A.call(()=>{snsSetActivity('upholstery');db.branches=[{id:'main',name:'الفرع الرئيسي'}];db.settings.activeBranch='main';
    db.products=[{id:'f',name:'فوم',unit:'لوح',qty:9,bq:{main:9},cost:100,price:150}];
    db.customers=[{id:'a',name:'ورشة بدون رقم',phone:'',balance:500},{id:'b',name:'ورشة برقم',phone:'01000000002',balance:700},{id:'c',name:'زبون خالص',phone:'',balance:0},{id:'d',name:'رقم تاني بس',phone:'',phone2:'01200000000',balance:90}];
    db.cash=[{id:'x',type:'out',amount:2000,desc:'سداد مورد',date:today(),acct:'cash'}];_rebuildCustIdx();_rebuildProdIdx();});
  await A.sync();
  // ١) لوحة المالك
  const dash=()=>A.call(()=>{go('dashboard');const c=document.querySelector('[data-negative-drawer]');return c?c.textContent.replace(/\s+/g,' '):'';});
  assert.match(dash(),/الخزينة النقدية بالسالب في البرنامج: -?2,000\.00|−2,000\.00|-2,000\.00/);assert.match(dash(),/سجّل رصيد أول المدة/);
  const C=createShopApp(pg,ids.cashier,'cashier');C.day(day);C.online(true);await C.evalJs('pullV2()');
  assert.equal(C.call(()=>{go('dashboard');return !!document.querySelector('[data-negative-drawer]');}),false,'cashier does not see it');
  A.call(()=>{db.cash.push({id:'o',type:'in',amount:5000,desc:'رصيد أول المدة',date:today(),acct:'cash'});});assert.equal(dash(),'','gone once the drawer is positive');
  // ٢) فلتر من غير رقم
  const f=A.call(()=>{go('customers');const chip=document.querySelector('#content button[data-tier="nophone"]');const label=chip?.textContent||'';chip?.click();
    return {label,rows:[...document.querySelectorAll('#snsCustomersList tbody tr')].map(r=>r.textContent.includes('ورشة بدون رقم')?'a':r.textContent.includes('ورشة برقم')?'b':r.textContent.includes('زبون خالص')?'c':r.textContent.includes('رقم تاني بس')?'d':'?').join(','),
      active:chip?.classList.contains('active')};});
  assert.deepEqual(JSON.parse(JSON.stringify(f)),{label:'📵 من غير رقم (1)',rows:'a',active:true});
  A.call(()=>{findCustomer('a').phone='01100000000';custTierFilter='';go('customers');});assert.equal(A.call(()=>!!document.querySelector('#content button[data-tier="nophone"]')),false,'chip hidden when nobody is missing a phone');
  // ٣) الملصقات
  const lbl=A.call(()=>{snsSetActivity('autoparts',{industryKey:'moto_parts'});db.products=[{id:'p',name:'تيل فرامل',unit:'طقم',qty:3,bq:{main:3},cost:60,price:90,sku:'TL-1',partNo:'45105-BX',fits:'بوكسر 150'}];_rebuildProdIdx();
    let html='';window.open=()=>({document:{write:h=>{html+=h;},close(){},open(){}},focus(){},print(){},close(){}});window._lblCat='';fatLabelsPrint();return html.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ');});
  assert.match(lbl,/TL-1 45105-BX يركب على: بوكسر 150/);
  assert.deepEqual(A.errors||[],[]);assert.deepEqual(C.errors||[],[]);
  console.log('PASS r176: negative drawer warning on the owner dashboard (not for cashiers), «no phone» customer filter, part number and fitment on price labels');
  process.exit(0);
})().catch(e=>{console.error(e);process.exit(1);});
