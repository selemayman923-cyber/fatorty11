// r118 — قرارات أ وب وج على خادم حقيقي (PGlite بكل ملفات SQL): مرتجع من غير فاتورة، ومرتجع للمورد من غير فاتورة، والاستبدال.
// قبل r118: مفيش طريقة خالص (الدالة snsFreeReturnForm مش موجودة) — الاختبار بيقع على الكود القديم.
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const plain=v=>JSON.parse(JSON.stringify(v));const r2=v=>Math.round(v*100)/100+0;
(async()=>{
  const pg=await createAccountingDatabase();const apps=[];
  try{
    for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
    await pg.exec(await fs.readFile('tools/fixtures/stock-reservations.sql.reference','utf8'));
    await pg.exec(await fs.readFile('supabase/sns-r75-stock-integrity.sql','utf8'));
    await pg.exec(await fs.readFile('supabase/sns-r76-supplier-finance.sql','utf8'));
    const serverDay=(await pg.query('select current_date::text as d')).rows[0].d;
    const owner=createShopApp(pg,ids.owner,'manager');apps.push(owner);owner.day(serverDay);owner.online(true);
    owner.call(()=>{snsSetActivity('upholstery');db.branches=[{id:'main',name:'الفرع الرئيسي'},{id:'home',name:'مخزن البيت'}];db.settings.activeBranch='main';
      db.products=[{id:'gl',name:'غرا تنجيد',unit:'علبة',qty:40,bq:{main:30,home:10},cost:45,price:70},
        {id:'r1',name:'قطيفة ملكي',cat:'أقمشة',unit:'متر',qty:80,bq:{main:50,home:30},cost:80,price:140,upholstery:{kind:'fabric',roll:'T-7',color:'كحلي'}},
        {id:'pw',name:'مخدة فايبر',unit:'قطعة',qty:20,bq:{main:20},cost:60,price:110,upholstery:{kind:'pillow'}},
        {id:'bt',name:'زراير تنجيد (علبة)',unit:'علبة',qty:15,bq:{main:15},cost:70,price:110}];
      db.suppliers=[{id:'s1',name:'مصنع المحلة',phone:'01200000001',balance:8000,openingBalance:8000,openingDate:today()}];
      db.customers=[{id:'w1',name:'ورشة الأمل',phone:'01100000001',balance:1200,openingBalance:1200,openingDate:today()}];
      db.cash=[{id:'open',type:'in',amount:30000,desc:'رصيد أول',date:today(),acct:'cash'}];_rebuildCustIdx();_rebuildProdIdx();
      window.confirmBox=async()=>true;});
    await owner.sync();
    // الحفظ بيبدأ مزامنة لوحده؛ نستنى اللي شغالة تخلص (snsWaitForSync زي التطبيق) قبل مزامنة الاختبار، عشان مايبقوش اتنين في نفس الوقت
    const syncAll=async()=>{await owner.evalJs('snsWaitForSync(CURRENT_ORG)');await owner.sync();};
    const tb=()=>owner.call(()=>{const t=fatTrialBalance('','');return r2((t.totalDebit||0)-(t.totalCredit||0));});const tb0=tb();
    const run=async(kind,opts,fill)=>{
      owner.call(([kind,opts])=>snsFreeReturnForm(kind,opts),[kind,opts]);
      owner.call(fill=>{for(const [pid,qty,price] of fill.lines){snsFreeRetAdd(pid);const l=snsFreeRet.lines.find(x=>x.pid===pid);l.qty=qty;if(price!=null)l.price=price;}
        const set=(id,v)=>{const e=document.getElementById(id);e.value=v;e.dispatchEvent(new Event('change',{bubbles:true}));};
        if(fill.party!=null)set('fr_party',fill.party);if(fill.wh)set('fr_wh',fill.wh);if(fill.mode)set('fr_mode',fill.mode);if(fill.acct)set('fr_acct',fill.acct);
        document.getElementById('fr_reason').value=fill.reason??'';snsFreeRetRender();},fill);
      const n=owner.call(()=>db.returns.length);
      await owner.evalJs('snsSaveFreeReturn()');await syncAll();
      return {saved:owner.call(()=>db.returns.length)>n,toast:owner.call(()=>document.getElementById('toast')?.textContent||'')};
    };
    const server=async kind=>Object.fromEntries(plain((await pg.query("select local_id,data from public.v2_records where org_id=$1 and kind=$2",[ids.mainShop,kind])).rows).map(r=>[r.local_id,r.data]));
    const check=async label=>{
      const st=plain(owner.call(()=>({products:db.products.map(p=>[p.id,p.qty,p.bq]),cust:db.customers.map(c=>[c.id,c.balance,r2(snsPartyStatementRows('customer',c).reduce((s,x)=>s+(+x.debit||0)-(+x.credit||0),0))]),
        sup:db.suppliers.map(c=>[c.id,c.balance,r2(-snsPartyStatementRows('supplier',c).reduce((s,x)=>s+(+x.debit||0)-(+x.credit||0),0))]),outbox:!!snsReadOutbox(),conflict:!!V2_CONFLICT_ORG,cash:cashBalance()})));
      assert.equal(st.outbox||st.conflict,false,label+': the server refused the sync '+JSON.stringify(st));
      for(const [id,b,s] of [...st.cust,...st.sup])assert.equal(b,s,label+': statement ≠ balance '+id);
      const sp=await server('products');
      for(const [id,qty,bq] of st.products){assert.ok(sp[id],label+' product on server '+id);assert.equal(+sp[id].qty,qty,label+' server qty '+id);assert.deepEqual(sp[id].bq,bq,label+' server bq '+id);
        assert.ok(qty>=0&&Object.values(bq).every(v=>v>=0),label+' negative stock '+id);assert.ok(Math.abs(Object.values(bq).reduce((a,b)=>a+b,0)-qty)<1e-6,label+' bq≠qty '+id);}
      assert.equal(tb(),tb0,label+': the books moved out of balance');assert.ok(st.cash>=0);
      return st;
    };

    // 1) كاشير: مقفول بسبب واضح
    owner.call(()=>{window.__role=db.settings.role;CURRENT_ROLE='cashier';db.settings.role='cashier';});
    owner.call(()=>snsFreeReturnForm('sale'));
    assert.match(owner.call(()=>document.getElementById('toast').textContent),/للمالك بس/);
    assert.equal(owner.call(()=>!!document.querySelector('[data-free-return]')),false);
    owner.call(()=>{CURRENT_ROLE='manager';db.settings.role=window.__role||'manager';});
    console.log('PASS a cashier is told «للمالك بس» and no form opens');

    // 2) السبب إلزامي، والمخدة بالعدد
    let r=await run('sale',{},{lines:[['gl',1.5]],reason:''});
    assert.equal(r.saved,false);assert.match(r.toast,/السبب|سبب/);
    owner.call(()=>closeModal());
    r=await run('sale',{},{lines:[['pw',1.5]],reason:'مخدة'});
    assert.equal(r.saved,false);assert.match(r.toast,/بالعدد الصحيح/);owner.call(()=>closeModal());
    console.log('PASS the reason is required, and pillows come back in whole numbers only');

    // 3) زبون نقدي: 1.5 علبة غرا + 3.5 متر قطيفة، الفلوس من الخزينة
    const cash0=owner.call(()=>cashBalance());
    r=await run('sale',{},{lines:[['gl',1.5],['r1',3.5,140]],wh:'home',mode:'refund',acct:'cash',reason:'الزبون رجّع ومعاهوش الفاتورة'});
    assert.equal(r.saved,true,r.toast);
    let st=await check('cash walk-in return');
    const rec=plain(owner.call(()=>db.returns.at(-1)));
    assert.equal(rec.noInvoice,true);assert.equal(rec.total,r2(1.5*70+3.5*140));assert.equal(rec.cost,r2(1.5*45+3.5*80));
    assert.equal(owner.call(()=>cashBalance()),r2(cash0-rec.total));
    const cut=plain(owner.call(()=>db.products.find(p=>p.sourceCut&&p.sourceCut.receiptId===db.returns.at(-1).id)));
    assert.ok(cut&&/قصّة مرتجعة · قطيفة ملكي/.test(cut.name),'fabric comes back as a separate returned cut');
    assert.deepEqual([cut.qty,cut.bq,cut.cost],[3.5,{home:3.5},80]);
    assert.deepEqual(st.products.find(p=>p[0]==='gl').slice(1),[41.5,{main:30,home:11.5}]);
    assert.deepEqual(st.products.find(p=>p[0]==='r1').slice(1),[80,{main:50,home:30}],'the roll itself is unchanged (cut is separate)');
    const posted=Object.values(await server('returns')).find(x=>x.id===rec.id);
    assert.ok(posted&&posted.noInvoice&&posted.reason==='الزبون رجّع ومعاهوش الفاتورة','the server keeps the return with its reason');
    console.log(`PASS walk-in return without invoice (1.5 glue + 3.5 m velvet, ${rec.total} from the drawer): accepted by the server, stock back in «مخزن البيت», fabric as «قصّة مرتجعة», books balanced`);

    // 4) ورشة: يتخصم من حسابها
    r=await run('sale',{},{lines:[['gl',2,65]],party:'w1',mode:'credit',reason:'رجّعت علبتين'});
    assert.equal(r.saved,true,r.toast);st=await check('workshop credit');
    assert.equal(st.cust[0][1],1200-130);
    const srvW=(await server('customers')).w1;assert.equal(+srvW.balance,1070);
    assert.ok(owner.call(()=>snsPartyStatementRows('customer',findCustomer('w1')).some(x=>/مرتجع من غير فاتورة/.test(x.desc)&&x.credit===130)));
    console.log('PASS workshop return without invoice: 130 off «ورشة الأمل» (device 1070 = statement = server), shown in the statement');

    // 5) مورد: يخصمها من حسابه، وبعدين يرجّع فلوس — والمخزن مايبقاش سالب
    r=await run('purchase',{},{lines:[['gl',50]],party:'s1',wh:'main',mode:'credit',reason:'معيب'});
    assert.equal(r.saved,false);assert.match(r.toast,/المخزن فيه 32/,JSON.stringify(r));owner.call(()=>closeModal());
    r=await run('purchase',{},{lines:[['gl',5,40]],party:'s1',wh:'main',mode:'credit',reason:'علب معيبة'});
    assert.equal(r.saved,true,r.toast);st=await check('supplier credit');
    assert.equal(st.sup[0][1],8000-200);assert.equal(+(await server('suppliers')).s1.balance,7800);
    const cash1=owner.call(()=>cashBalance());
    r=await run('purchase',{},{lines:[['gl',2.5,45]],party:'s1',wh:'home',mode:'refund',acct:'cash',reason:'المورد رجّع فلوس'});
    assert.equal(r.saved,true,r.toast);st=await check('supplier refund');
    assert.equal(owner.call(()=>cashBalance()),r2(cash1+112.5));
    // 41.5 (main 30 + home 11.5) + 2 من الورشة على الرئيسي − 5 من الرئيسي − 2.5 من البيت
    assert.deepEqual(st.products.find(p=>p[0]==='gl').slice(1),[36,{main:27,home:9}]);
    console.log('PASS supplier return without invoice: blocked above warehouse stock with the amount; 200 off the supplier (7800 on the server); a cash refund of 112.5 into the drawer');

    // 6) الاستبدال: رجّع علبة غرا ب70 وأخد علبة زراير ب110 → الكاشير بيقول «الزبون يدفع الفرق 40»
    r=await run('sale',{exchange:true},{lines:[['gl',1]],mode:'refund',acct:'cash',reason:'استبدال لون'});
    assert.equal(r.saved,true,r.toast);
    const hint=owner.call(()=>{posTap('bt');renderCart();posUpdateTotals();return document.querySelector('.sns-exchange-hint')?.textContent||'';});
    assert.match(hint,/استبدال/);assert.match(hint,/الزبون يدفع الفرق/);assert.match(hint,/40\.00/);
    const drawer=owner.call(()=>cashBalance());
    owner.call(()=>{const p=document.getElementById('posPay');p.value='cash';p.dispatchEvent(new Event('change',{bubbles:true}));posCheckout();try{closeModal();}catch(_){}});
    await syncAll();st=await check('exchange');
    assert.equal(owner.call(()=>cashBalance()),r2(drawer+110),'the drawer receives the new sale; net with the refund = the 40 difference');
    assert.equal(owner.call(()=>!!window._snsExchange),false);
    console.log('PASS exchange: 1 glue (70) back, a box of buttons (110) out → the till says «الزبون يدفع الفرق 40.00»; net drawer +40; banner clears after the sale');
    for(const a of apps)assert.deepEqual(a.errors,[]);
  }finally{for(const a of apps)try{a.close();}catch(_){}}
})().catch(e=>{console.error(e);process.exit(1);});
