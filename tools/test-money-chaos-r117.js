// r117 — فوضى الفلوس على خادم حقيقي (PGlite): بيع آجل بكسور، تحصيل، مقدم، رد فلوس، وكل أنواع «تصفية / تسوية الحساب»
// r120: + إلغاء إيصالات وسندات وتسويات عشوائية بين العمليات.
// r121: + مرتجع جزئي واستبدال (بفرق، على حساب الورشة) من فواتير عشوائية.
// (خصم، تصفية بخصم، زيادة، تعديل لرقم متفق عليه) للورش والمورد، بترتيب عشوائي ببذرة ثابتة.
// بعد كل عملية: رصيد الجهاز = الكشف = الخادم، والقيود متوازنة، والمخزون مش سالب.
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const plain=v=>JSON.parse(JSON.stringify(v));const r2=v=>Math.round(v*100)/100+0;
const rng=seed=>()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296;};
const SEEDS=(process.env.MONEY_SEEDS||'11,23,37,41,59').split(',').map(Number),OPS=+process.env.MONEY_OPS||100;
(async()=>{
  const totals={};
  for(const seed of SEEDS){
    const pg=await createAccountingDatabase();const apps=[];
    try{
      for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
      await pg.exec(await fs.readFile('tools/fixtures/stock-reservations.sql.reference','utf8'));
      await pg.exec(await fs.readFile('supabase/sns-r75-stock-integrity.sql','utf8'));
      await pg.exec(await fs.readFile('supabase/sns-r76-supplier-finance.sql','utf8'));
      await pg.exec(await fs.readFile('supabase/sns-r117-cairo-date.sql','utf8'));
      const serverDay=(await pg.query('select current_date::text as d')).rows[0].d;
      const owner=createShopApp(pg,ids.owner,'manager');apps.push(owner);owner.day(serverDay);owner.online(true);
      owner.call(()=>{snsSetActivity('upholstery');db.branches=[{id:'main',name:'الفرع الرئيسي'}];db.settings.activeBranch='main';
        db.products=[{id:'gl',name:'غرا تنجيد',unit:'علبة',qty:400,bq:{main:400},cost:45,price:70},{id:'zp',name:'سوستة',unit:'قطعة',qty:900,bq:{main:900},cost:3,price:6.5}];
        db.suppliers=[{id:'s1',name:'مصنع المحلة',phone:'01200000001',balance:8000,openingBalance:8000,openingDate:today()}];
        db.customers=[{id:'w1',name:'ورشة الأمل',phone:'01100000001',balance:1200,openingBalance:1200,openingDate:today()},
          {id:'w2',name:'ورشة النور',phone:'01100000002',balance:0},{id:'w3',name:'ورشة السلام',phone:'01100000003',balance:0}];
        db.cash=[{id:'open',type:'in',amount:30000,desc:'رصيد أول',date:today(),acct:'cash'}];_rebuildCustIdx();_rebuildProdIdx();
        window.confirmBox=async()=>true;window.fatAskAccount=async()=>'cash';});
      await owner.sync();
      const tb0=owner.call(()=>{const t=fatTrialBalance('','');return r2((t.totalDebit||0)-(t.totalCredit||0));});
      const settle=async(kind,id,fields)=>{
        owner.call(([kind,id])=>snsSettleAccount(kind,id),[kind,id]);
        const ok=owner.call(fields=>{const f=document.querySelector('[data-settle-account]');if(f.elements.nature)f.elements.nature.value='real';if(!f)return false;f.elements.mode.value=fields.mode;f.elements.mode.dispatchEvent(new Event('change',{bubbles:true}));
          for(const [k,v] of Object.entries(fields))if(k!=='mode'&&f.elements[k])f.elements[k].value=v;f.dispatchEvent(new Event('input',{bubbles:true}));
          return !f.querySelector('[type=submit]').disabled;},fields);
        if(!ok){owner.call(()=>closeModal());return 'refused-on-screen';}
        await owner.evalJs("snsSaveSettleAccount(document.querySelector('[data-settle-account]'))");await owner.sync();
        return /اتسجلت التسوية/.test(owner.call(()=>document.getElementById('toast')?.textContent||''))?'posted':'FAILED '+owner.call(()=>document.getElementById('toast')?.textContent);
      };
      const r=rng(seed),rv=rng(seed+1000),rx=rng(seed+2000),rc=rng(seed+3000),pick=a=>a[Math.floor(r()*a.length)];const tally={};
      for(let i=0;i<OPS;i++){
        const roll=r(),w=pick(['w1','w2','w3']);let op,out;
        const bal=owner.call(id=>findCustomer(id).balance,w),sb=owner.call(()=>findSupplier('s1').balance);
        if(roll<0.25){op='creditFraction';const q=pick([1.5,2.5,0.25,3]),pid=pick(['gl','zp']);
          out=owner.call(([w,q,pid])=>{go('pos');cart=[];posTap(pid);cart.at(-1).qty=q;renderCart();const s=document.getElementById('posCustomer');s.value=w;s.dispatchEvent(new Event('change',{bubbles:true}));
            const p=document.getElementById('posPay');p.value='credit';p.dispatchEvent(new Event('change',{bubbles:true}));const n=db.sales.length;posCheckout();try{closeModal();}catch(_){}return db.sales.length>n?'sold '+q:'refused';},[w,q,pid]);}
        else if(roll<0.35){op='collect';if(!(bal>0))out='skip';else{owner.call(()=>{window.promptBox=async()=>'';});await owner.evalJs(`snsSettleParty('sale','${w}',{preset:{amount:${r2(bal*pick([0.3,0.5]))||1},account:'cash'}})`);out='collected';}}
        else if(roll<0.45){op='advance';if(bal>0)out='skip';else{await owner.evalJs(`snsSettleParty('sale','${w}',{preset:{amount:${pick([150,300])},account:'cash'}})`);out='advance';}}
        else if(roll<0.53){op='refund';if(!(bal<0))out='skip';else out=await settle('customers',w,{mode:'refund',amount:String(r2(-bal*pick([0.5,1]))),refundAccount:'cash',reason:'رد فلوس الورشة'});}
        else if(roll<0.65){op='discount';if(!(bal>0))out='skip';else out=await settle('customers',w,{mode:'discount',amount:String(pick([0.5,5,r2(bal%10)||1])),reason:'إسقاط كسور'});}
        else if(roll<0.73){op='custSettle';if(!(bal>0))out='skip';else out=await settle('customers',w,{mode:'settle',paid:String(Math.max(0,r2(bal-pick([0,3,25])))),account:'cash',reason:'تصفية حساب الورشة'});}
        else if(roll<0.80){op='increase';out=await settle('customers',w,{mode:'increase',amount:pick(['40','12.5']),reason:'فرق قديم'});}
        else if(roll<0.86){op='setAgreed';out=await settle('customers',w,{mode:'set',target:pick(['0','100','250.75']),side:'us',reason:'مطابقة مع دفتر الورشة'});}
        else if(roll<0.94){op='supplierSettle';if(!(sb>0))out='skip';else out=await settle('suppliers','s1',{mode:'settle',paid:String(Math.max(0,r2(sb-pick([0,50,200])))),account:'cash',reason:'تصفية حساب المورد'});}
        else{op='buyCredit';out=owner.call(q=>{go('purchases');invoiceForm('purchase',null,'s1');invLines=[{pid:'gl',qty:q,price:40}];renderInvLines();calcInv();
            const pm=document.getElementById('inv_pm');if(pm){pm.value='credit';pm.dispatchEvent(new Event('change',{bubbles:true}));}const n=db.purchases.length;return Promise.resolve(saveInvoice()).then(()=>{try{closeModal();}catch(_){}return db.purchases.length>n?'bought':'refused';});},pick([5,10]));
          out=await out;}
        await owner.sync();
        const key=op+':'+String(out).split(' ')[0];tally[key]=(tally[key]||0)+1;totals[key]=(totals[key]||0)+1;
        assert.ok(!String(out).startsWith('FAILED'),`seed ${seed} op ${i} ${op}: ${out}`);
        // r125: قفل الفواتير المفتوحة من الرصيد المقدم (ببذرة لوحدها): مابيغيّرش رصيد ولا قيد ولا خزنة
        if(rc()<0.15){
          const kind=rc()<0.7?'customer':'supplier',pid=kind==='customer'?w:'s1';
          const before=plain(owner.call(([kind,pid])=>{const p=(kind==='customer'?findCustomer:findSupplier)(pid);return {bal:p.balance,cash:cashBalance(),stmt:snsPartyLedgerBalance(kind,p)};},[kind,pid]));
          const applied=owner.call(([kind,pid])=>snsApplyPartyCredit(kind,pid,{quiet:true}),[kind,pid]);
          if(applied>0){await owner.sync();tally['applyCredit:'+kind]=(tally['applyCredit:'+kind]||0)+1;totals['applyCredit:'+kind]=(totals['applyCredit:'+kind]||0)+1;}
          const after=plain(owner.call(([kind,pid])=>{const p=(kind==='customer'?findCustomer:findSupplier)(pid);return {bal:p.balance,cash:cashBalance(),stmt:snsPartyLedgerBalance(kind,p)};},[kind,pid]));
          assert.deepEqual(after,before,`seed ${seed} op ${i} applyCredit moved money`);
        }
        // r120: إلغاء إيصال/سند أو تسوية عشوائية بين العمليات (ببذرة منفصلة عشان ترتيب العمليات القديم مايتغيرش)
        if(rv()<0.12){
          const party=rv()<0.75?['customer',w]:['supplier','s1'];
          const open=plain(owner.call(([kind,id])=>{const isC=kind==='customer',p=isC?findCustomer(id):findSupplier(id),docKind=isC?'receipt':'voucher';
            return {docs:snsMoneyDocsOfParty(kind,p).filter(d=>!snsMoneyDocIssue(docKind,d.no)).map(d=>d.no),docKind,
              adj:snsPBPartyHistory(isC?'customers':'suppliers',id).map(x=>x.batch).filter(b=>!snsPBBatchIssue(b)&&Math.abs(snsPBBatchDelta(b))>=0.005).map(b=>b.id)};},party));
          const choices=[...open.docs.map(no=>['doc',no]),...open.adj.map(id=>['adj',id])];
          if(choices.length){
            const [type,ref]=choices[Math.floor(rv()*choices.length)];
            owner.call(()=>{window.promptBox=async()=>'إلغاء في الفوضى';});
            await owner.evalJs(type==='doc'?`snsVoidMoneyDoc('${open.docKind}',${ref})`:`snsVoidPartyAdjustment(${JSON.stringify(ref)})`);
            await owner.evalJs('snsWaitForSync(CURRENT_ORG)');await owner.sync();
            const text=owner.call(()=>document.getElementById('toast')?.textContent||'');
            const vkey=(type==='doc'?'void'+open.docKind:'voidSettle')+':'+party[0];tally[vkey]=(tally[vkey]||0)+1;totals[vkey]=(totals[vkey]||0)+1;
            assert.match(text,/اتلغ/,`seed ${seed} op ${i} ${vkey}: ${text}`);
          }
        }
        // r121: مرتجع جزئي أو استبدال من فاتورة عشوائية للورشة (ببذرة منفصلة)
        if(rx()<0.1){
          const target=plain(owner.call(w=>{const list=bf(db.sales).filter(s=>s.customerId===w&&!s.voided&&!(s.items||[]).some(i=>i.measure));
            for(const s of list.reverse()){const av=snsReturnAvailability(s,snsInvoiceReturns(s,'sale'));if(av.needsReview)continue;const l=av.lines.find(x=>x._maxRet>=0.25);if(l)return {id:s.id,lineId:l.lineId,max:l._maxRet};}return null;},w));
          if(target){
            const q=rx()<0.5?target.max:Math.max(0.25,Math.floor(target.max*2)/4),exchange=rx()<0.5;
            const before=owner.call(()=>db.returns.length);
            owner.call(([t,q])=>{returnForm('sale',t.id);const l=retLines.find(x=>x.lineId===t.lineId);l.ret=q;calcRet();const r=document.getElementById('retReason');if(r)r.value=r.options[1].value;},[target,q]);
            owner.evalJs(`saveReturn(${exchange?'{exchange:true}':''})`);try{owner.call(()=>closeModal());}catch(_){}
            const made=owner.call(n=>db.returns.length>n,before);
            let rkey=(exchange?'exchange':'partialReturn')+':'+(made?'done':'refused');
            if(made&&exchange){
              const sold=owner.call(()=>{cart=[];posTap('zp');cart.at(-1).qty=2;renderCart();const p=document.getElementById('posPay');p.value='credit';p.dispatchEvent(new Event('change',{bubbles:true}));
                const n=db.sales.length;posCheckout();try{closeModal();}catch(_){}return db.sales.length>n&&!!db.sales.reduce((a,b)=>(+b.no>+a.no?b:a)).exchangeOf;});
              rkey='exchange:'+(sold?'linked':'unlinked');
            }
            await owner.evalJs('snsWaitForSync(CURRENT_ORG)');await owner.sync();
            tally[rkey]=(tally[rkey]||0)+1;totals[rkey]=(totals[rkey]||0)+1;
            assert.ok(made,`seed ${seed} op ${i} ${rkey}: `+owner.call(()=>document.getElementById('toast')?.textContent||''));
            if(exchange)assert.equal(rkey,'exchange:linked',`seed ${seed} op ${i}: the new sale links to the exchange`);
          }
        }
        // الثوابت
        const st=plain(owner.call(()=>{const stmt=(k,p)=>r2(snsPartyStatementRows(k,p).reduce((s,x)=>s+(+x.debit||0)-(+x.credit||0),0));
          const t=fatTrialBalance('','');
          return {c:db.customers.map(c=>[c.id,r2(+c.balance||0),stmt('customer',c)]),s:[r2(+findSupplier('s1').balance||0),r2(-stmt('supplier',findSupplier('s1')))],
            tb:r2((t.totalDebit||0)-(t.totalCredit||0)),neg:db.products.filter(p=>p.qty<-1e-9||Object.values(p.bq||{}).some(v=>v<-1e-9)).map(p=>p.id),
            bq:db.products.filter(p=>Math.abs(Object.values(p.bq||{}).reduce((a,b)=>a+(+b||0),0)-p.qty)>1e-6).map(p=>p.id),cash:cashBalance(),outbox:!!snsReadOutbox()};}));
        const ctx=`seed ${seed} op ${i} ${op} → ${out}: ${JSON.stringify(st)}`;
        for(const [id,b,s] of st.c)assert.equal(b,s,'customer statement ≠ balance '+id+' '+ctx);
        assert.equal(st.s[0],st.s[1],'supplier statement ≠ balance '+ctx);
        assert.equal(st.tb,tb0,'the books moved out of balance '+ctx);
        assert.deepEqual([st.neg,st.bq,st.outbox],[[],[],false],ctx);
        assert.ok(st.cash>=-0.005,'negative cash '+ctx);
        const srv=plain((await pg.query("select local_id,(data->>'balance')::numeric b from public.v2_records where org_id=$1 and kind in ('customers','suppliers') order by local_id",[ids.mainShop])).rows);
        const local=Object.fromEntries([...st.c.map(([id,b])=>[id,b]),['s1',st.s[0]]]);
        for(const row of srv)assert.equal(r2(+row.b),local[row.local_id],'server ≠ device '+row.local_id+' '+ctx);
      }
      for(const a of apps)assert.deepEqual(a.errors,[],'page errors seed '+seed);
      console.log(`MONEY seed ${seed}`,JSON.stringify(tally));
    }finally{for(const a of apps)try{a.close();}catch(_){}await pg.close();}
  }
  console.log(`PASS money chaos: ${SEEDS.length} seeds × ${OPS} — fractional credit sales, collections, advances, refunds, every kind of settlement, random voids of receipts, vouchers and settlements, partial returns and exchanges keep device = statement = server, balanced books, no negative stock or cash`,JSON.stringify(totals));
})().catch(e=>{console.error(e);process.exitCode=1;});
