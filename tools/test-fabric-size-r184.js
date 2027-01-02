// r184: كتان الخلفية «زي نظام الإسفنج»: قطعة بالمقاس (طول × عرض) — السعر والمخزون بالمساحة ÷ عرض التوب، والخادم والمرتجع بنفس الأرقام.
// 180×90 مرتين من توب عرضه 150 = 2.16 متر. والطرق القديمة ماتتغيرش، والكاشير مايشوفش الطريقة الجديدة غير لما المالك يسجّل العرض.
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const plain=v=>JSON.parse(JSON.stringify(v));const tick=(ms=60)=>new Promise(r=>setTimeout(r,ms));
(async()=>{const pg=await createAccountingDatabase();
  for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  await pg.exec(await fs.readFile('tools/fixtures/stock-reservations.sql.reference','utf8'));
  for(const f of ['sns-r75-stock-integrity.sql','sns-r76-supplier-finance.sql','sns-r117-cairo-date.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  const day=(await pg.query('select current_date::text d')).rows[0].d;
  const M=createShopApp(pg,ids.owner,'manager');M.day(day);M.online(true);
  M.call(()=>{snsSetActivity('upholstery');db.branches=[{id:'main',name:'الرئيسي'}];db.settings.activeBranch='main';
    db.products=[{id:'kt',name:'كتان خلفيه',unit:'متر',cat:'أقمشة',qty:50,bq:{main:50},cost:95,price:125,upholstery:{kind:'fabric',roll:'ك1',color:'اوفيات'}}];
    db.customers=[{id:'w1',name:'ورشة الأمل',phone:'01100000001',balance:0}];db.banks=[];
    db.cash=[{id:'open',type:'in',amount:5000,note:'رصيد أول',date:today(),acct:'cash'}];
    _rebuildCustIdx();_rebuildProdIdx();window.confirmBox=async()=>true;window.fatAskAccount=async()=>'cash';window.printThermal=()=>{};
    window.pick=(pid,fields)=>{if(current!=='pos')go('pos');posTap(pid);for(const [k,v] of Object.entries(fields)){const el=document.getElementById('up_pick_'+k);el.value=v;el.dispatchEvent(new Event(el.tagName==='SELECT'?'change':'input',{bubbles:true}));}};
    window.modes=()=>[...document.getElementById('up_pick_mode').options].map(o=>o.value);
    window.pickState=()=>({off:document.getElementById('up_pick_add').disabled,info:document.getElementById('up_pick_info').textContent,width:!document.getElementById('up_pick_roll_width').closest('label').hidden});
    window.sell=method=>{document.getElementById('posCustomer').value='w1';const p=document.getElementById('posPay');p.value=method;p.dispatchEvent(new Event('change',{bubbles:true}));posCheckout();try{closeModal();}catch(_){}};});
  await M.sync();
  const settle=async()=>{await tick();await M.evalJs('snsWaitForSync(CURRENT_ORG)');await M.sync();};
  const server=async(kind,id)=>(await pg.query('select data from v2_records where kind=$1 and local_id=$2',[kind,id])).rows[0]?.data;
  const agree=async()=>{const local=plain(M.call(()=>db.products.map(p=>[p.id,p.qty,p.bq.main])));
    for(const [id,qty,bq] of local){const p=await server('products',id);assert.equal(+p.qty,qty,'server stock '+id);assert.equal(+p.bq.main,bq);}
    assert.equal(+(await server('customers','w1')).balance,M.call(()=>findCustomer('w1').balance),'server balance');
    assert.equal(M.call(()=>window._snsLastSyncError||''),'');};

  // الكاشير: من غير عرض متسجل القايمة زي ما هي بالظبط
  const old=['m','yd','fabric_cm','fabric_cuts','fabric_roll'];
  assert.deepEqual(plain(M.call(()=>{db.settings.role='cashier';const r=CURRENT_ROLE;CURRENT_ROLE='cashier';go('pos');posTap('kt');const m=modes(),d=document.getElementById('up_pick_mode').value;closeModal();db.settings.role='manager';CURRENT_ROLE=r;return [m,d];})),[old,'m']);
  // المالك: الطريقة الجديدة آخر اختيار، والمتر لسه الافتراضي
  M.call(()=>pick('kt',{}));
  assert.deepEqual(plain(M.call(()=>[modes(),document.getElementById('up_pick_mode').value,pickState().width])),[[...old,'fabric_size'],'m',false]);
  M.call(()=>pick('kt',{mode:'fabric_size',length:'180',width:'90',count:'2'}));
  let s=plain(M.call(()=>pickState()));assert.equal(s.off,true);assert.equal(s.width,true);assert.match(s.info,/عرض التوب/);
  M.call(()=>pick('kt',{mode:'fabric_size',roll_width:'150',length:'180',width:'160'}));
  s=plain(M.call(()=>pickState()));assert.equal(s.off,true);assert.match(s.info,/أكبر من عرض التوب/);
  M.call(()=>pick('kt',{mode:'fabric_size',roll_width:'150',length:'180',width:'90',count:'2'}));
  s=plain(M.call(()=>pickState()));assert.equal(s.off,false,s.info);assert.match(s.info,/3\.6 متر/);
  assert.equal(M.call(()=>findProduct('kt').upholstery.widthCm),undefined,'nothing saved before adding');
  M.call(()=>upholsteryConfirm());
  const line=plain(M.call(()=>({q:cart[0].qty,t:r2(lineUnit(cart[0])*cart[0].qty),n:lineName(cart[0]),w:findProduct('kt').upholstery.widthCm,a:db.audit.at(-1).action})));
  assert.deepEqual([line.q,line.t,line.w,line.a],[2.16,270,150,'تسجيل عرض التوب']);assert.match(line.n,/180 × 90 سم · 2 قطعة/);
  M.call(()=>sell('credit'));await settle();
  let sale=plain(M.call(()=>db.sales.at(-1)));
  assert.equal(sale.total,270);assert.equal(M.call(()=>findProduct('kt').qty),47.84);assert.equal(M.call(()=>findCustomer('w1').balance),270);await agree();
  assert.deepEqual(plain(M.call(()=>snsInvoiceSaleUnit(db.sales.at(-1).items[0]))),{amount:2,label:'قطعة'});
  assert.equal(M.call(()=>db.stockMoves.filter(m=>m.pid==='kt'&&m.delta===-2.16).length),1,'one stock move');

  // الإلغاء المباشر ممنوع زي القصّات، والمرتجع بعدد القطع
  await M.evalJs(`delSale(${JSON.stringify(sale.id)})`);assert.ok(!M.call(()=>db.sales.at(-1).voided));
  const giveBack=async n=>{M.call(([id,n])=>{returnForm('sale',id);const i=document.querySelector('#modal .inv-items input[type=number]');window._max=i.max;i.value=n;i.dispatchEvent(new Event('input',{bubbles:true}));},[sale.id,n]);
    await M.evalJs('saveReturn()');try{M.call(()=>closeModal());}catch(_){}await settle();return plain(M.call(()=>db.returns.at(-1)||null));};
  await giveBack('0.5');assert.equal(M.call(()=>db.returns.length),0,'half a piece is refused');
  const ret=await giveBack('1');assert.equal(M.call(()=>window._max),'2');
  assert.equal(ret.total,135);assert.equal(ret.items[0].qty,1.08);assert.match(ret.items[0].name,/180 × 90 سم · مرتجع 1 قطعة من 2/);
  const cut=plain(M.call(id=>findProduct(id),ret.items[0].remnantIds[0]));
  assert.equal(cut.qty,1.08);assert.match(cut.name,/180 × 90 سم/);assert.equal(cut.sourceCut.width,90);assert.equal(M.call(()=>findProduct('kt').qty),47.84);
  assert.equal(M.call(()=>findCustomer('w1').balance),135);await agree();
  // القصّة المرتجعة تتباع بنفس مقاسها، وماينفعش يتباع منها مقاس أكبر
  M.call(id=>pick(id,{mode:'fabric_size',length:'100',width:'100'}),cut.id);assert.match(M.call(()=>pickState().info),/أكبر من القصّة/);
  M.call(id=>{pick(id,{mode:'fabric_size',length:'90',width:'180'});},cut.id);assert.equal(M.call(()=>pickState().off),false);M.call(()=>closeModal());
  const ret2=await giveBack('1');assert.equal(ret2.total,135);assert.equal(M.call(()=>findCustomer('w1').balance),0);await agree();
  // إلغاء المرتجع يرجّع القيمة والقطعة
  M.call(()=>{cart=[];});await M.evalJs(`snsReverseReturn(${JSON.stringify(ret2.id)})`);M.call(()=>{posCheckout();try{closeModal();}catch(_){}});await settle();
  assert.equal(M.call(()=>findCustomer('w1').balance),135);assert.equal(M.call(id=>findProduct(id).qty,ret2.items[0].remnantIds[0]),0);await agree();

  // مقاس بكسور (33×47 من 150 ×7) + مرتجع كامل + إلغاؤه
  M.call(()=>{cart=[];pick('kt',{mode:'fabric_size',length:'47',width:'33.3',count:'7'});upholsteryConfirm();sell('credit');});await settle();
  sale=plain(M.call(()=>db.sales.at(-1)));assert.equal(sale.items[0].qty,0.730380);assert.equal(sale.total,91.3);await agree();
  const all=await giveBack('7');assert.equal(all.total,91.3);assert.equal(all.items[0].remnantIds.length,7);assert.equal(M.call(()=>findCustomer('w1').balance),135);await agree();
  M.call(()=>{cart=[];});await M.evalJs(`snsReverseReturn(${JSON.stringify(all.id)})`);M.call(()=>{posCheckout();try{closeModal();}catch(_){}});await settle();
  assert.equal(M.call(()=>findCustomer('w1').balance),226.3);await agree();

  // بعد تسجيل العرض: الكاشير يشوف الطريقة ومن غير خانة العرض، والمتر لسه الأول
  assert.deepEqual(plain(M.call(()=>{db.settings.role='cashier';const r=CURRENT_ROLE;CURRENT_ROLE='cashier';cart=[];pick('kt',{mode:'fabric_size',length:'180',width:'90'});
    const o=[modes().at(-1),pickState().width,pickState().off];closeModal();posTap('kt');o.push(document.getElementById('up_pick_mode').value);closeModal();db.settings.role='manager';CURRENT_ROLE=r;return o;})),['fabric_size',false,false,'m']);
  // تغيير عرض التوب بعدين مايغيّرش فاتورة قديمة ولا مرتجعها
  M.call(()=>{findProduct('kt').upholstery.widthCm=300;save();});
  assert.equal(M.call(()=>snsFabricPieceQty(db.sales[0].items[0].measure)),1.08);
  // المتر والقصّات المتساوية زي ما هم
  M.call(()=>{cart=[];pick('kt',{mode:'m',amount:'3'});upholsteryConfirm();pick('kt',{mode:'fabric_cuts',amount:'250',count:'2'});upholsteryConfirm();});
  assert.deepEqual(plain(M.call(()=>cart.map(c=>[c.qty,c.measure]))),[[3,{mode:'m',amount:3}],[5,{mode:'fabric_cuts',amount:250,count:2}]]);
  console.log('PASS r184 fabric pieces by size: area ÷ roll width drives price, stock, server, piece returns and their cancellation; old modes unchanged');
  process.exit(0);
})().catch(e=>{console.error(e);process.exit(1);});
