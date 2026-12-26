// r140 — فوضى الفلوس 2 (المرحلة الأخيرة): خلطة عشوائية ببذرة ثابتة من الميزات الجديدة مع القديمة، على خادم حقيقي (PGlite):
// بيع كاش/آجل، تحصيل، شيك من ورشة (صرف لخزنة/بنك، رفض، تظهير لمورد)، شيك لمورد (صرف/رفض)، شراء مدفوع/آجل، نقص/فرق وزن،
// مرتجع بيع (كاش/رصيد)، قسط جمعية. من جهاز المالك ومن جهاز المحاسب بالتبادل.
// بعد كل عملية: رصيد كل طرف على الجهاز = الكشف = الخادم، الخزنة والبنك = مجموع الحركات = الخادم، القيود متوازنة، مفيش مخزون سالب، مفيش حاجة عالقة.
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const plain=v=>JSON.parse(JSON.stringify(v));const r2=v=>Math.round(v*100)/100+0;const tick=(ms=20)=>new Promise(r=>setTimeout(r,ms));
const rng=seed=>()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296;};
const SEEDS=(process.env.CHAOS2_SEEDS||'7,19').split(',').map(Number),OPS=+process.env.CHAOS2_OPS||35;
(async()=>{const totals={};
  for(const seed of SEEDS){const pg=await createAccountingDatabase();const apps=[];try{
    for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
    await pg.exec(await fs.readFile('tools/fixtures/stock-reservations.sql.reference','utf8'));
    for(const f of ['sns-r75-stock-integrity.sql','sns-r76-supplier-finance.sql','sns-r117-cairo-date.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
    const day=(await pg.query('select current_date::text d')).rows[0].d;
    const A=createShopApp(pg,ids.owner,'manager');apps.push(A);A.day(day);A.online(true);
    A.call(()=>{snsSetActivity('upholstery');db.branches=[{id:'main',name:'الرئيسي'}];db.settings.activeBranch='main';
      db.products=[{id:'fm',name:'فوم أصفر',unit:'لوح',qty:500,bq:{main:500},cost:130,price:150},{id:'gl',name:'غرا',unit:'كيلو',qty:300,bq:{main:300},cost:40,price:70,allowFraction:true}];
      db.customers=[{id:'w1',name:'ورشة الأمل',phone:'01100000001',balance:2000,openingBalance:2000,openingDate:today()},{id:'w2',name:'ورشة النور',phone:'01100000002',balance:0}];
      db.suppliers=[{id:'s1',name:'مصنع المحلة',phone:'01200000001',balance:3000,openingBalance:3000,openingDate:today()}];
      db.banks=[{id:'b1',name:'بنك مصر',opening:0}];
      db.cash=[{id:'open',type:'in',amount:50000,note:'رصيد أول',date:today(),acct:'cash'}];
      db.settings.savingsCircles=[{id:'c1',name:'جمعية الحاج محمود',amount:500,months:40,turn:20,start:today().slice(0,7),day:1}];
      _rebuildCustIdx();_rebuildProdIdx();});
    await A.sync();
    const C=createShopApp(pg,ids.accountant,'accountant');apps.push(C);C.day(day);C.online(true);await C.evalJs('pullV2()');
    for(const app of [A,C])app.call(()=>{window.confirmBox=async()=>true;window.fatAskAccount=async()=>'cash';window.promptBox=async()=>'';window.printThermal=()=>{};});
    const settle=async app=>{await app.evalJs('snsWaitForSync(CURRENT_ORG)');await app.sync();};
    const r=rng(seed),pick=a=>a[Math.floor(r()*a.length)];const tally={};let chequeNo=1000;
    const tb0=A.call(()=>{const t=fatTrialBalance('','');return r2((t.totalDebit||0)-(t.totalCredit||0));});
    for(let i=0;i<OPS;i++){
      const app=r()<0.65?A:C,who=app===A?'owner':'accountant';
      await app.evalJs('pullV2()');
      const roll=r();let op,out='skip';
      const w=pick(['w1','w2']);
      if(roll<0.14){op='sale';if(app===C)out='skip';else{const pay=pick(['cash','credit']),q=pick([1,2,3]);
        out=app.call(([w,pay,q])=>{go('pos');cart=[];posTap('fm');cart.at(-1).qty=q;renderCart();const s=document.getElementById('posCustomer');s.value=w;s.dispatchEvent(new Event('change',{bubbles:true}));
          const p=document.getElementById('posPay');p.value=pay;p.dispatchEvent(new Event('change',{bubbles:true}));const n=db.sales.length;posCheckout();try{closeModal();}catch(_){}return db.sales.length>n?'sold':'refused '+document.getElementById('toast').textContent;},[w,pay,q]);await tick(60);}}
      else if(roll<0.24){op='collect';const bal=app.call(w=>findCustomer(w).balance,w);if(bal>50){await app.evalJs(`snsSettleParty('sale','${w}',{preset:{amount:${r2(bal*0.3)},account:'cash'}})`);try{app.call(()=>closeModal());}catch(_){}out='collected';}}
      else if(roll<0.40){op='chequeIn';const no=String(++chequeNo),amount=pick([200,350.5,600]);
        app.call(([w,no,amount])=>{go('cheques');snsChequeForm('in');const f=document.querySelector('[data-cheque-form]');f.elements.party.value=w;f.elements.no.value=no;f.elements.amount.value=String(amount);},[w,no,amount]);
        await app.evalJs("snsSaveCheque(document.querySelector('[data-cheque-form]'))");out='received';}
      else if(roll<0.48){op='chequeOut';const no=String(++chequeNo),amount=pick([150,400]);
        app.call(([no,amount])=>{go('cheques');snsChequeForm('out');const f=document.querySelector('[data-cheque-form]');f.elements.party.value='s1';f.elements.no.value=no;f.elements.amount.value=String(amount);},[no,amount]);
        await app.evalJs("snsSaveCheque(document.querySelector('[data-cheque-form]'))");out='issued';}
      else if(roll<0.66){op='chequeAct';const pending=plain(app.call(()=>snsChequeRows().filter(x=>snsChequeStatus(x)==='pending').map(x=>({id:x.id,dir:x.cheque.dir,amount:x.amount}))));
        if(pending.length){const c=pick(pending);const act=c.dir==='in'?pick(['clear','clear','bounce','endorse']):pick(['clear','bounce']);
          if(act==='bounce'&&app!==A){out='bounce:owner-only';}
          else if(act==='clear'){const acct=pick(['cash','b1']);const have=app.call(acct=>acct==='cash'?cashBalance():bankBalance(acct),acct);
            if(c.dir==='out'&&c.amount>have){out='clear:no-funds';}
            else{app.call(([id,acct])=>{snsChequeClearForm(id);document.querySelector('[data-cheque-clear] select').value=acct;},[c.id,acct]);await app.evalJs("snsChequeClear(document.querySelector('[data-cheque-clear]'))");out='cleared:'+acct;}}
          else if(act==='bounce'){await app.evalJs(`snsChequeBounce('${c.id}')`);out='bounced';}
          else{app.call(id=>{snsChequeEndorseForm(id);document.querySelector('[data-cheque-endorse] select').value='s1';},c.id);await app.evalJs("snsChequeEndorse(document.querySelector('[data-cheque-endorse]'))");out='endorsed';}}}
      else if(roll<0.76){op='buy';if(app===C)out='skip';else{const pay=pick(['cash','credit']);
        app.call(pay=>{invoiceForm('purchase',null,'s1');invLines=[{pid:'gl',qty:20,price:40}];renderInvLines();calcInv();const pm=document.getElementById('inv_pm');pm.value=pay;pm.dispatchEvent(new Event('change',{bubbles:true}));},pay);
        await app.evalJs('saveInvoice()');try{app.call(()=>closeModal());}catch(_){}out='bought:'+pay;}}
      else if(roll<0.86){op='shortage';const p=plain(app.call(()=>{const list=db.purchases.filter(x=>!x.voided&&x.supplierId==='s1');for(const x of list.reverse()){const av=snsReturnAvailability(x,snsInvoiceReturns(x,'purchase'));if(av.lines[0]?._maxRet>=1)return x.id;}return null;}));
        if(p){app.call(id=>{viewInvoice('purchase',id);document.querySelector('[data-purchase-shortage]').click();const f=document.querySelector('[data-shortage]');const inp=f.querySelector('[data-line="0"]');inp.value=String(Math.max(0,+inp.dataset.max-0.75));snsPurchaseShortageNext(f);},p);
          const n=app.call(()=>db.returns.length);await app.evalJs('saveReturn()');try{app.call(()=>closeModal());}catch(_){}out=app.call(n=>db.returns.length>n,n)?'short:'+(app.call(()=>db.returns.at(-1).keptAsCredit?'credit':'due')):'refused '+app.call(()=>document.getElementById('toast').textContent);}}
      else if(roll<0.94){op='saleReturn';const s=plain(app.call(w=>{const list=db.sales.filter(x=>x.customerId===w&&!x.voided);for(const x of list.reverse()){const av=snsReturnAvailability(x,snsInvoiceReturns(x,'sale'));if(av.lines[0]?._maxRet>=1)return x.id;}return null;},w));
        if(s){const credit=r()<0.5;app.call(([id,credit])=>{returnForm('sale',id);retLines[0].ret=1;calcRet();const rr=document.getElementById('retReason');if(rr){rr.value=rr.options[1].value;}
            if(credit){const b=document.querySelector('[data-return-credit] input[value=credit]');if(b){b.checked=true;b.dispatchEvent(new Event('change',{bubbles:true}));}}},[s,credit]);
          const n=app.call(()=>db.returns.length);await app.evalJs('saveReturn()');try{app.call(()=>closeModal());}catch(_){}out=app.call(n=>db.returns.length>n,n)?'returned:'+(credit?'credit':'cash'):'refused '+app.call(()=>document.getElementById('toast').textContent);}}
      else{op='circle';if(app!==A)out='skip';else{app.call(()=>{go('circles');snsCircleMoveForm('c1','pay');document.querySelector('[data-circle-move] select').value='cash';});await app.evalJs("snsCircleMove(document.querySelector('[data-circle-move]'))");out='paid';}}
      try{app.call(()=>closeModal());}catch(_){}
      await settle(app);
      const key=op+':'+String(out).split(' ')[0];tally[key]=(tally[key]||0)+1;totals[key]=(totals[key]||0)+1;
      assert.ok(!String(out).startsWith('refused'),`seed ${seed} op ${i} ${who} ${op}: ${out}`);
      // الثوابت على الجهاز اللي عمل العملية + الخادم
      const st=plain(app.call(()=>{const t=fatTrialBalance('','');return {
        c:db.customers.map(c=>[c.id,r2(+c.balance||0),snsPartyLedgerBalance('customer',c)]),s:[r2(+findSupplier('s1').balance||0),snsPartyLedgerBalance('supplier',findSupplier('s1'))],
        cash:r2(cashBalance()),bank:r2(bankBalance('b1')),tb:r2((t.totalDebit||0)-(t.totalCredit||0)),balanced:t.balanced,
        neg:db.products.filter(p=>p.qty<-1e-9||Object.values(p.bq||{}).some(v=>v<-1e-9)).map(p=>p.id),outbox:(snsReadOutbox?.()||[]).length,conflict:V2_CONFLICT_ORG};}));
      const srv=Object.fromEntries((await pg.query("select kind,local_id,data from public.v2_records where org_id=$1 and kind in ('customers','suppliers')",[ids.mainShop])).rows.map(x=>[x.local_id,r2(+x.data.balance)]));
      const srvCash=(await pg.query("select data from public.v2_records where org_id=$1 and kind='cash'",[ids.mainShop])).rows.map(x=>x.data);
      const sum=acct=>r2(srvCash.filter(m=>(m.acct||'cash')===acct).reduce((t,m)=>t+(m.type==='in'?1:-1)*(+m.amount||0),0));
      const ctx=`seed ${seed} op ${i} ${who} ${op} → ${out}: ${JSON.stringify(st)}`;
      for(const [id,b,s] of st.c){assert.equal(b,s,'customer statement ≠ balance '+id+' '+ctx);assert.equal(srv[id],b,'customer server ≠ device '+id+' '+ctx);}
      assert.equal(st.s[0],st.s[1],'supplier statement ≠ balance '+ctx);assert.equal(srv.s1,st.s[0],'supplier server ≠ device '+ctx);
      assert.equal(sum('cash'),st.cash,'drawer: server ≠ device '+ctx);assert.equal(r2(sum('b1')),st.bank,'bank: server ≠ device '+ctx);
      assert.equal(st.tb,tb0,'books moved '+ctx);assert.ok(st.balanced,ctx);
      assert.deepEqual([st.neg,st.outbox,st.conflict],[[],0,null],ctx);
    }
    // الجهازين بيتفقوا في الآخر
    await A.evalJs('pullV2()');await C.evalJs('pullV2()');
    const snap=app=>plain(app.call(()=>[db.customers.map(c=>r2(c.balance)),r2(findSupplier('s1').balance),r2(cashBalance()),r2(bankBalance('b1')),db.sales.length,db.returns.length,db.cash.length]));
    assert.deepEqual(snap(C),snap(A),'seed '+seed+': both devices agree');
    console.log('seed',seed,JSON.stringify(tally));
  }finally{for(const a of apps)try{a.close();}catch(_){} await pg.close();}}
  console.log(`PASS money chaos 2: ${SEEDS.length} seeds × ${OPS} — cheques (receive, clear to cash/bank, bounce, endorse, supplier cheques), short deliveries on paid and credit invoices, sale returns as cash or credit, circles, from the owner and the accountant: device = statement = server for every party, drawer and bank match the server, books balanced, no negative stock, nothing stuck, both devices agree`,JSON.stringify(totals));
  process.exit(0);
})().catch(e=>{console.error(e);process.exit(1);});
