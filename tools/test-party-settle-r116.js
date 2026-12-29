// r116 — «يصفّي حساب المورد/الورشة من غير فاتورة»: شاشة «تصفية / تسوية الحساب» فوق sns_apply_party_balances، على خادم حقيقي (PGlite).
// المطلوب: الرصيد يتصفّى، الفلوس الفعلية تطلع/تدخل الخزينة، الفرق قيد تسوية بالحساب المقابل الصح، والكشف = الرصيد، والقيود متوازنة، والخادم مطابق للجهاز.
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const plain=v=>JSON.parse(JSON.stringify(v));
(async()=>{
  const pg=await createAccountingDatabase();const apps=[];
  try{
    for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
    await pg.exec(await fs.readFile('tools/fixtures/stock-reservations.sql.reference','utf8'));
    await pg.exec(await fs.readFile('supabase/sns-r75-stock-integrity.sql','utf8'));
    await pg.exec(await fs.readFile('supabase/sns-r76-supplier-finance.sql','utf8'));
    const serverDay=(await pg.query('select current_date::text as d')).rows[0].d; // يوم الخادم (UTC) عشان الجهاز والخادم يبقوا نفس اليوم
    const owner=createShopApp(pg,ids.owner,'manager');apps.push(owner);owner.day(serverDay);owner.online(true);
    owner.call(()=>{snsSetActivity('upholstery');db.branches=[{id:'main',name:'الفرع الرئيسي'},{id:'home',name:'مخزن البيت'}];db.settings.activeBranch='main';
      db.suppliers=[{id:'s1',name:'مصنع المحلة',phone:'01200000001',balance:10000,openingBalance:10000,openingDate:today()}];
      db.customers=[{id:'w1',name:'ورشة الأمل',phone:'01100000001',balance:1000,openingBalance:1000,openingDate:today()},{id:'w2',name:'ورشة النور',phone:'01100000002',balance:0}];
      db.cash=[{id:'open',type:'in',amount:20000,desc:'رصيد أول',date:today(),acct:'cash'}];_rebuildCustIdx();});
    await owner.sync();
    const settle=async(kind,id,fields)=>{
      owner.call(([kind,id])=>snsSettleAccount(kind,id),[kind,id]);
      owner.call(fields=>{const f=document.querySelector('[data-settle-account]');if(f.elements.nature)f.elements.nature.value='real';for(const [k,v] of Object.entries(fields)){f.elements[k].value=v;}f.dispatchEvent(new Event('input',{bubbles:true}));},fields);
      const preview=owner.call(()=>document.querySelector('[data-settle-preview]').textContent.replace(/\s+/g,' ').trim());
      await owner.evalJs("snsSaveSettleAccount(document.querySelector('[data-settle-account]'))");
      await owner.sync();
      return {preview,toast:owner.call(()=>document.getElementById('toast')?.textContent||'')};
    };
    const state=()=>owner.call(()=>{const stmt=(k,p)=>snsPartyStatementRows(k,p).reduce((s,r)=>s+(+r.debit||0)-(+r.credit||0),0);
      return {s1:findSupplier('s1').balance,s1stmt:-stmt('supplier',findSupplier('s1')),w1:findCustomer('w1').balance,w1stmt:stmt('customer',findCustomer('w1')),
        w2:findCustomer('w2').balance,w2stmt:stmt('customer',findCustomer('w2')),cash:cashBalance(),balanced:fatTrialBalance('','').balanced};});
    const server=async(kind,id)=>plain((await pg.query('select data from public.v2_records where org_id=$1 and kind=$2 and local_id=$3',[ids.mainShop,kind,id])).rows[0]?.data);

    // 1) المورد: عليك 10,000 — دفعت 9,500 والباقي خصم من المورد
    let r=await settle('suppliers','s1',{mode:'settle',paid:'9500',account:'cash',reason:'تصفية حساب آخر السنة'});
    assert.match(r.preview,/خصم/);assert.match(r.toast,/اتسجلت التسوية/);
    let st=state();
    assert.deepEqual([st.s1,r2(st.s1stmt),st.cash,st.balanced],[0,0,10500,true],'supplier settle '+JSON.stringify(st));
    assert.equal((await server('suppliers','s1')).balance,0);
    const journal=owner.call(()=>fatBuildJournal('','').filter(j=>/تسوية رصيد/.test(j.desc)).flatMap(j=>j.lines.map(l=>[l.acct,(+l.debit||0)+0,(+l.credit||0)+0])));
    const labels=owner.call(()=>[snsAccountLabel('2100'),snsAccountLabel('4210')]);
    assert.equal(JSON.stringify(journal),JSON.stringify([[labels[0],500,0],[labels[1],0,500]]),'journal '+JSON.stringify(journal));
    assert.equal(labels[1],'خصم مكتسب من الموردين');
    console.log('PASS supplier owed 10,000: paid 9,500 cash and the 500 rest posted as a supplier discount (2100→4210); balance, statement, cash and server agree');

    // 2) الورشة: عليها 1,000 — خصم 50 من غير فلوس
    r=await settle('customers','w1',{mode:'discount',amount:'50',reason:'خصم تصفية'});
    st=state();assert.deepEqual([st.w1,r2(st.w1stmt),st.balanced],[950,950,true],'customer discount '+JSON.stringify(st));
    console.log('PASS workshop owes 1,000: a 50 discount with no cash leaves 950 on the balance and the statement (5295)');

    // 3) زيادة على حساب الورشة من غير فاتورة، وتصحيح لرقم متفق عليه
    await settle('customers','w1',{mode:'increase',amount:'120.5',reason:'فرق قديم ماتسجلش'});
    st=state();assert.deepEqual([st.w1,r2(st.w1stmt)],[1070.5,1070.5]);
    await settle('customers','w1',{mode:'set',target:'1000',side:'us',reason:'مطابقة مع دفتر الورشة'});
    st=state();assert.deepEqual([st.w1,r2(st.w1stmt),st.balanced],[1000,1000,true]);
    console.log('PASS adding 120.50 with no invoice and correcting to an agreed 1,000 both post and reconcile');

    // 4) ورشة مش عليها حاجة بتدفع مقدم، وبعدين المحل يرد لها جزء
    owner.call(()=>{window.promptBox=async()=>'300';window.fatAskAccount=async()=>'cash';});
    await owner.evalJs("snsSettleParty('sale','w2')");await owner.sync();
    st=state();assert.deepEqual([st.w2,r2(st.w2stmt)],[-300,-300],'advance '+JSON.stringify(st));
    await settle('customers','w2',{mode:'refund',amount:'100',refundAccount:'cash',reason:'رد باقي المقدم'});
    st=state();assert.deepEqual([st.w2,r2(st.w2stmt),st.balanced],[-200,-200,true],'refund '+JSON.stringify(st));
    assert.equal((await server('customers','w2')).balance,-200);
    console.log('PASS a workshop with nothing due pays 300 in advance (credit 300), then the shop refunds 100 in cash (credit 200)');

    // 5) أي غلط بيترفض من غير ما حاجة تتغير
    const before=JSON.stringify(state());
    owner.call(()=>snsSettleAccount('customers','w1'));
    const blocked=owner.call(()=>{const f=document.querySelector('[data-settle-account]');if(f.elements.nature)f.elements.nature.value='real';f.elements.mode.value='discount';f.elements.amount.value='5000';f.elements.reason.value='غلط';f.dispatchEvent(new Event('input',{bubbles:true}));
      return [document.querySelector('[data-settle-preview]').textContent,f.querySelector('[type=submit]').disabled];});
    assert.match(blocked[0],/أكبر من الرصيد/);assert.equal(blocked[1],true);
    owner.call(()=>closeModal());assert.equal(JSON.stringify(state()),before);
    for(const app of apps)assert.deepEqual(app.errors,[]);
    console.log('PASS a discount bigger than the balance is refused on screen and nothing changes');
    console.log('PASS party settlement r116');
  }finally{for(const a of apps)a.close();await pg.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
function r2(v){return Math.round(v*100)/100+0;}
