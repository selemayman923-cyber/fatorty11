// r154 — جهازين مع بعض + فوضى الفلوس بالعمليات الجديدة (r147–r151)، على خادم حقيقي (PGlite).
// المالك والكاشير بيشتغلوا في نفس الوقت، وساعات النت بيقطع عند واحد منهم وبيرجع بعد كام فاتورة.
// العمليات: بيع كاش/آجل لنفس الصنف من الجهازين، نص لوح، الزيادة في الدفع تنزل من الرصيد أو تبقى عربون،
// «يدفع معاها من القديم» كاش وكارت، تعديل السعر في الفاتورة قبل الحفظ، مرتجع من فاتورة فيها تحصيل قديم،
// أسعار شاملة الضريبة، وتحويل من مخزن التخزين ثم البيع.
// بعد كل عملية: رصيد كل عميل = كشفه = الخادم، الدرج = الحركات = الخادم، الميزان متوازن، مفيش سالب،
// مجموع المخازن = الكمية، ومفيش ازدواج (كل فاتورة مرة واحدة على الخادم). وفي الآخر الجهازين بيتفقوا.
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const plain=v=>JSON.parse(JSON.stringify(v));const r2=v=>Math.round(v*100)/100+0;const tick=(ms=40)=>new Promise(r=>setTimeout(r,ms));
const rng=seed=>()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296;};
const SEEDS=(process.env.TWO_SEEDS||'11,23,37').split(',').map(Number),OPS=+process.env.TWO_OPS||45;
(async()=>{const totals={};
  for(const seed of SEEDS){const pg=await createAccountingDatabase();const apps=[];try{
    for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
    await pg.exec(await fs.readFile('tools/fixtures/stock-reservations.sql.reference','utf8'));
    for(const f of ['sns-r75-stock-integrity.sql','sns-r76-supplier-finance.sql','sns-r117-cairo-date.sql','sns-r82-warehouse-availability.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
    const day=(await pg.query('select current_date::text d')).rows[0].d;
    const A=createShopApp(pg,ids.owner,'manager');apps.push(A);A.day(day);A.online(true);
    A.call(()=>{snsSetActivity('upholstery');db.branches=[{id:'main',name:'الفرع الرئيسي'},{id:'home',name:'مخزن البيت',storage:true}];db.settings.activeBranch='main';
      Object.assign(db.settings,{cashierMustShift:false,vat:0,posVat:false,vatInclusive:false});
      db.products=[{id:'fm',name:'فوم أصفر 4 سم',unit:'لوح',qty:400,bq:{main:300,home:100},cost:130,price:150},
        {id:'v15',name:'فوم بنفسجي 15 سم | 120×200 سم | كثافة 37',unit:'قطعة',qty:6.5,bq:{main:6.5},cost:1800,price:2370},
        {id:'qt',name:'قطيفة بيج',unit:'متر',qty:900,bq:{main:900},cost:80,price:140}];
      db.customers=[{id:'w1',name:'ورشة الأمل',phone:'01100000001',balance:5000,openingBalance:5000,openingDate:today()},{id:'w2',name:'ورشة النور',phone:'01100000002',balance:0}];
      db.banks=[{id:'card',name:'ماكينة الفيزا',opening:0}];
      _rebuildCustIdx();_rebuildProdIdx();});
    await A.evalJs('snsWaitForSync(CURRENT_ORG)');await A.sync();
    const C=createShopApp(pg,ids.cashier,'cashier');apps.push(C);C.day(day);C.online(true);await C.evalJs('pullV2()');
    for(const app of [A,C])app.call(()=>{window.confirmBox=async()=>true;window.fatAskAccount=async()=>'cash';window.promptBox=async()=>'';window.printThermal=()=>{};db.settings.cashierMustShift=false;});
    const online={A:true,C:true};const nameOf=app=>app===A?'A':'C';
    const settle=async app=>{if(!online[nameOf(app)])return;await app.evalJs('snsWaitForSync(CURRENT_ORG)');await app.sync();};
    const r=rng(seed),pick=a=>a[Math.floor(r()*a.length)];const tally={};
    const consistent=app=>app.call(()=>db.customers.every(c=>Math.abs((+c.balance||0)-snsPartyLedgerBalance('customer',c))<0.005)&&!snsReadOutbox());
    const reconnected=async app=>{for(let k=0;k<60;k++){await tick(50);if(consistent(app))return;}};
    const tb0=A.call(()=>{const t=fatTrialBalance('','');return r2((t.totalDebit||0)-(t.totalCredit||0));});
    const sale=(app,o)=>app.call(o=>{go('pos');cart=[];for(const l of o.lines){if(l.tap){posTap(l.pid);const q=document.getElementById('pickQty');if(q)pickerConfirm();}else cart.push({lid:uid(),pid:l.pid,qty:l.qty,price:l.price});}
        if(o.reprice&&cart.length){cart[0].price=o.reprice;}renderCart();
        const s=document.getElementById('posCustomer');if(s){s.value=o.cust||'';s.dispatchEvent(new Event('change',{bubbles:true}));}
        const p=document.getElementById('posPay');p.value=o.pay||'cash';p.dispatchEvent(new Event('change',{bubbles:true}));
        if(o.acct){const a=document.getElementById('posAcct');if(a){a.value=o.acct;a.dispatchEvent(new Event('change',{bubbles:true}));}}
        if(o.old){const a=document.getElementById('posOldAmt');if(!a)return 'refused no-old-panel';a.value=String(o.old);a.dispatchEvent(new Event('input',{bubbles:true}));}
        if(o.extra){const rc=document.getElementById('posReceived');rc.value=String(posCalc().total+o.extra);rc.dispatchEvent(new Event('input',{bubbles:true}));posUpdateChange();
          const bx=document.getElementById('posExtraToAccount');if(!bx)return 'refused no-extra-box';bx.checked=true;bx.dispatchEvent(new Event('change',{bubbles:true}));}
        const n=db.sales.length;posCheckout();try{closeModal();}catch(_){}
        return db.sales.length>n?'sold':'refused '+(document.getElementById('toast')?.textContent||'');},o);
    for(let i=0;i<OPS;i++){
      // النت: ساعات واحد من الجهازين بيقطع، وبيرجع بعد كام عملية
      if(r()<0.12){const who=pick(['A','C']);const dev=who==='A'?A:C;online[who]=!online[who];dev.online(online[who]);
        // زي المتصفح بالظبط: حدث «online»، والبرنامج هو اللي يبعت ويسحب لوحده
        if(online[who]){dev.call(()=>window.dispatchEvent(new Event('online')));await reconnected(dev);}}
      const app=r()<0.55?A:C,who=app===A?'owner':'cashier';
      if(online[nameOf(app)])await app.evalJs('pullV2()');
      const roll=r();let op,out='skip';const w=pick(['w1','w2']);
      const bal=app.call(w=>+findCustomer(w).balance||0,w);
      if(roll<0.22){op='sameItem';out=sale(app,{lines:[{pid:'fm',qty:pick([1,2,3]),price:150}],cust:w,pay:pick(['cash','credit'])});}
      else if(roll<0.30){op='halfSheet';const here=app.call(()=>+(findProduct('v15').bq?.main||0));out=here>=0.5?sale(app,{lines:[{pid:'v15',qty:0.5,price:2370}],pay:'cash'}):'skip';}
      else if(roll<0.42){op='extra';out=sale(app,{lines:[{pid:'qt',qty:pick([1.5,2,3.25]),price:140}],cust:w,pay:'cash',extra:pick([50,120.5,300])});}
      else if(roll<0.56){op='old';out=bal>=100?sale(app,{lines:[{pid:'qt',qty:1,price:140}],cust:w,pay:pick(['cash','card']),acct:'card',old:r2(Math.min(bal,pick([100,250.75,600])))}):'skip';}
      else if(roll<0.64){op='reprice';out=sale(app,{lines:[{pid:'fm',qty:1,price:150}],reprice:pick([140,145.5]),cust:w,pay:'cash'});}
      else if(roll<0.72){op='vatIncl';if(app!==A)out='skip';else{A.call(()=>Object.assign(db.settings,{vat:14,posVat:true,vatInclusive:true}));out=sale(A,{lines:[{pid:'qt',qty:1,price:114}],pay:'cash'});A.call(()=>Object.assign(db.settings,{vat:0,posVat:false,vatInclusive:false}));}}
      else if(roll<0.82){op='bring';if(app!==A||!online.A)out='skip';else{
        out=A.call(()=>{go('pos');cart=[];const here=+(findProduct('fm').bq?.main||0),home=+(findProduct('fm').bq?.home||0);if(home<1)return 'skip';
          window._snsAfterBring={pid:'fm',to:'main',at:Date.now()};fatTransferModal('fm',null,null,'home');const t=document.getElementById('tf_to');if(t){t.value='main';fatTfPreview();}
          const q=document.querySelector('#modal input[type=number]');if(q){q.value='2';q.dispatchEvent(new Event('input',{bubbles:true}));}return 'opened '+here;});
        if(String(out).startsWith('opened')){await A.evalJs('fatTfConfirm()');await tick(80);try{A.call(()=>closeModal());}catch(_){}A.call(()=>{cart=[];renderCart();});out='moved';}}}
      else{op='returnOld';const s=app!==A?null:plain(app.call(w=>{const list=db.sales.filter(x=>x.customerId===w&&!x.voided);for(const x of list.reverse()){const av=snsReturnAvailability(x,snsInvoiceReturns(x,'sale'));if(av.lines[0]?._maxRet>=1)return x.id;}return null;},w));
        if(s&&online[nameOf(app)]){app.call(id=>{returnForm('sale',id);retLines.forEach(l=>l.ret=0);retLines[0].ret=Math.min(1,retLines[0]._maxRet||retLines[0].qty);calcRet();const rr=document.getElementById('retReason');if(rr&&rr.options?.length>1)rr.value=rr.options[1].value;},s);
          const n=app.call(()=>db.returns.length);await app.evalJs('saveReturn()');try{app.call(()=>closeModal());}catch(_){}
          out=app.call(n=>db.returns.length>n,n)?'returned':'refused '+app.call(()=>document.getElementById('toast').textContent);}}
      try{app.call(()=>closeModal());}catch(_){}
      await tick(60);await settle(app);
      const key=op+':'+String(out).split(' ')[0];tally[key]=(tally[key]||0)+1;totals[key]=(totals[key]||0)+1;
      if(process.env.TWO_VERBOSE)console.log('op',i,who,op,w,JSON.stringify(online),out,JSON.stringify(plain(app.call(()=>db.customers.map(c=>[c.id,r2(+c.balance||0),snsPartyLedgerBalance('customer',c)])))));
      const ctxBase=`seed ${seed} op ${i} ${who} ${op} (online ${JSON.stringify(online)}) → ${out}`;
      assert.ok(!String(out).startsWith('refused'),ctxBase);
      // على الجهاز اللي اشتغل
      const st=plain(app.call(()=>{const t=fatTrialBalance('','');return {
        c:db.customers.map(c=>[c.id,r2(+c.balance||0),snsPartyLedgerBalance('customer',c)]),cash:r2(cashBalance()),card:r2(bankBalance('card')),tb:r2((t.totalDebit||0)-(t.totalCredit||0)),balanced:t.balanced,
        neg:db.products.filter(p=>p.qty<-1e-9||Object.values(p.bq||{}).some(v=>v<-1e-9)).map(p=>p.id),
        bqOff:db.products.filter(p=>Math.abs(Object.values(p.bq||{}).reduce((s,v)=>s+(+v||0),0)-(+p.qty||0))>1e-6).map(p=>[p.id,p.qty,p.bq])};}));
      const ctx=ctxBase+': '+JSON.stringify(st);
      for(const [id,b,s] of st.c)assert.equal(b,s,'customer statement ≠ balance '+id+' '+ctx);
      assert.ok(st.balanced,'books not balanced '+ctx);assert.equal(st.tb,tb0,'books moved '+ctx);
      assert.deepEqual([st.neg,st.bqOff],[[],[]],'stock '+ctx);
      if(online[nameOf(app)]){
        const srv=Object.fromEntries((await pg.query("select local_id,data from public.v2_records where org_id=$1 and kind='customers'",[ids.mainShop])).rows.map(x=>[x.local_id,r2(+x.data.balance)]));
        const srvCash=(await pg.query("select data from public.v2_records where org_id=$1 and kind='cash'",[ids.mainShop])).rows.map(x=>x.data);
        const sum=acct=>r2(srvCash.filter(m=>(m.acct||'cash')===acct).reduce((t,m)=>t+(m.type==='in'?1:-1)*(+m.amount||0),0));
        const otherOffline=!online[app===A?'C':'A'];
        if(!otherOffline){for(const [id,b] of st.c)assert.equal(srv[id],b,'customer server ≠ device '+id+' '+ctx);assert.equal(sum('cash'),st.cash,'drawer: server ≠ device '+ctx);assert.equal(sum('card'),st.card,'card: server ≠ device '+ctx);}
        const dup=(await pg.query("select data->>'no' no,count(*) n from public.v2_records where org_id=$1 and kind='sales' group by 1 having count(*)>1",[ids.mainShop])).rows;
        assert.deepEqual(dup,[],'the same invoice number twice on the server '+ctx);
      }
    }
    // النت يرجع للاتنين، والجهازين لازم يتفقوا مع الخادم
    for(const [k,app] of [['A',A],['C',C]]){if(!online[k]){online[k]=true;app.online(true);app.call(()=>window.dispatchEvent(new Event('online')));await reconnected(app);}}
    for(let k=0;k<3;k++){for(const app of [A,C]){await app.evalJs('pullV2()');await settle(app);}}
    const snap=app=>plain(app.call(()=>({c:db.customers.map(c=>r2(c.balance)),cash:r2(cashBalance()),card:r2(bankBalance('card')),sales:db.sales.length,returns:db.returns.length,stock:db.products.map(p=>[p.id,r2(p.qty),p.bq]),outbox:(snsReadOutbox?.()||[]).length,conflict:V2_CONFLICT_ORG})));
    const a=snap(A),c=snap(C);assert.deepEqual(c,a,'seed '+seed+': both devices agree');assert.equal(a.outbox,0,'nothing stuck');assert.equal(a.conflict,null);
    const srvSales=+(await pg.query("select count(*) n from public.v2_records where org_id=$1 and kind='sales'",[ids.mainShop])).rows[0].n;
    assert.equal(srvSales,a.sales,'every sale once on the server');
    console.log('seed',seed,JSON.stringify(tally));
  }finally{for(const a of apps)try{a.close();}catch(_){} await pg.close();}}
  console.log(`PASS r154 two devices + new money operations: ${SEEDS.length} seeds × ${OPS} — owner and cashier selling the same item, the internet dropping on one device and coming back, half sheets, extra payment to balance or deposit, «يدفع معاها من القديم» cash and card, price edit before saving, returns after old-debt collection, prices including VAT, bringing stock from the storage warehouse: statement = balance = server, drawer and card = server, books balanced, no negative stock, warehouses add up, no invoice twice, both devices agree`,JSON.stringify(totals));
  process.exit(0);
})().catch(e=>{console.error(e);process.exit(1);});
