// r119 — البرنامج مايزحمش الخادم (بعد حادثة 21 ديسمبر):
// ١) الخادم واقع: المحاولات التلقائية بتستنى أطول كل مرة (١، ٢، ٥، ١٠، ١٥ دقيقة)، والسحب التلقائي مابيبعتش ولا طلب وهو مستني،
//    والعمليات محفوظة على الجهاز، ولما الخادم يرجع والمستخدم يضغط نقطة المزامنة كل حاجة بتوصل مرة واحدة من غير تكرار.
// ٢) السحب التلقائي بيسأل سؤال صغير الأول، ومابيسحبش كل بيانات المحل غير لو فيه تغيير (إضافة/تعديل/مسح/إعدادات) أو عدّى ١٠ دقايق.
// ٣) طلب بيانات من غير رد بيتقطع بعد مهلة، وطلبات الدخول مابتتقطعش.
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const plain=v=>JSON.parse(JSON.stringify(v));
const idle=async x=>{for(let i=0;i<200&&x.evalJs('window._syncLock');i++)await new Promise(r=>setTimeout(r,10));};
(async()=>{const pg=await createAccountingDatabase();const apps=[];try{
  for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  const a=createShopApp(pg,ids.owner,'manager'),b=createShopApp(pg,ids.owner,'manager');apps.push(a,b);
  for(const x of [a,b]){x.day('2026-12-21');x.online(true);}
  a.call(()=>{snsSetActivity('upholstery');db.branches=[{id:'main',name:'الفرع الرئيسي'},{id:'home',name:'مخزن البيت'}];
    db.products=[{id:'roll',name:'قطيفة',cat:'أقمشة',unit:'متر',qty:20,bq:{main:20,home:0},cost:80,price:140}];_rebuildProdIdx();});
  await a.sync();

  // ── ١) الخادم واقع ──
  const sbA=a.evalJs('sb'),realRpc=sbA.rpc;let calls=0,down=true;
  sbA.rpc=async function(name,req){if(name==='sns_apply_changes_checked'){calls++;if(down)return {error:{message:'upstream connect error',code:'',details:'503'}};}return realRpc.call(this,name,req);};
  a.call(()=>{db.customers.push({id:'c1',name:'ورشة الأمل',phone:'01000000001',balance:0});});
  await a.evalJs('save()');
  assert.equal(calls,1);
  assert.ok(a.evalJs('snsReadOutbox()'),'the change is kept on the device');
  const waits=[];const wait=()=>a.evalJs('snsSyncBackoff.until-Date.now()');
  waits.push(wait());
  // السحب التلقائي وهو مستني: ولا طلب
  for(let i=0;i<5;i++)await a.evalJs('fatAutoPull()');
  assert.equal(calls,1,'auto pull sends nothing while waiting');
  // كل محاولة يدوية فاشلة بتطوّل الانتظار
  for(let i=0;i<5;i++){a.evalJs('snsSyncReview()');await idle(a);waits.push(wait());}
  assert.deepEqual(waits.map(ms=>ms/60000),[1,2,5,10,15,15]);
  assert.equal(calls,6);
  assert.equal(a.evalJs('V2_CONFLICT_ORG'),null,'a down server is not a conflict: no review needed');
  // الخادم رجع، المستخدم ضغط نقطة المزامنة
  down=false;a.evalJs('snsSyncReview()');await idle(a);
  assert.equal(a.evalJs('snsReadOutbox()'),null,'everything was sent');
  assert.deepEqual(plain(a.evalJs('({...snsSyncBackoff})')),{fails:0,until:0});
  assert.equal((await pg.query("select count(*)::int n from public.v2_records where kind='customers' and local_id='c1'")).rows[0].n,1,'saved once');
  console.log('PASS server down: the device waits 1, 2, 5, 10, 15, 15 minutes between automatic tries, auto pull sends nothing while waiting, the change stays on the device, and after the server returns it is saved once');

  // ── ٢) السحب الخفيف ──
  const sbB=b.evalJs('sb'),realFrom=sbB.from;let fullPages=0,marks=0;
  sbB.from=function(table){const q=realFrom.call(this,table);const range=q.range,limit=q.limit;
    q.range=async(...x)=>{fullPages++;return range(...x);};q.limit=async(...x)=>{marks++;return limit(...x);};return q;};
  const tick=async()=>{b.evalJs('snsAutoPullState.lastPull=0');fullPages=0;marks=0;await b.evalJs('fatAutoPull()');return [marks,fullPages>0];};
  assert.deepEqual(await tick(),[1,true],'first auto pull: small question, then the full pull');
  assert.equal(b.evalJs("db.customers.find(c=>c.id==='c1')?.name"),'ورشة الأمل');
  assert.deepEqual(await tick(),[1,false],'nothing changed: only the small question');
  assert.deepEqual(await tick(),[1,false]);
  a.call(()=>{findProduct('roll').price=150;});await a.sync();
  assert.deepEqual(await tick(),[1,true],'an edit on another device triggers the full pull');
  assert.equal(b.evalJs("findProduct('roll').price"),150);
  assert.deepEqual(await tick(),[1,false]);
  a.call(()=>{db.customers=db.customers.filter(c=>c.id!=='c1');});await a.sync();
  assert.equal((await pg.query("select count(*)::int n from public.v2_records where kind='customers' and local_id='c1'")).rows[0].n,0);
  assert.deepEqual(await tick(),[1,true],'a delete on another device triggers the full pull');
  assert.equal(b.evalJs("db.customers.some(c=>c.id==='c1')"),false);
  a.call(()=>{db.settings.company='أقمشة بدران';});await a.sync();
  assert.deepEqual(await tick(),[1,true],'a settings change on another device triggers the full pull');
  assert.equal(b.evalJs('db.settings.company'),'أقمشة بدران');
  assert.deepEqual(await tick(),[1,false]);
  // r170: السحب الكامل الاحتياطي بقى كل 30 دقيقة بدل 10 (توفير نقل البيانات)
  b.evalJs('snsAutoPullState.lastFullPull-=11*60000');
  assert.deepEqual(await tick(),[1,false],'no full pull after 11 minutes when nothing changed');
  b.evalJs('snsAutoPullState.lastFullPull-=20*60000');
  assert.deepEqual(await tick(),[1,true],'a full pull at least every 30 minutes');
  // لو السؤال الصغير فشل: مفيش سحب كامل، والجهاز يستنى
  b.cloudFailure({message:'upstream timeout',code:''});
  assert.deepEqual(await tick(),[1,false]);
  assert.equal(b.evalJs('snsSyncBackoff.fails'),1);
  b.cloudFailure(null);
  assert.deepEqual(await tick(),[0,false],'still waiting');
  await b.evalJs('snsRefreshStockNow()');
  assert.equal(b.evalJs('snsSyncBackoff.fails'),0,'«حدّث الرصيد» tries at once and succeeds');
  console.log('PASS auto pull asks a small question first: full pull only after an edit, a delete, a settings change, or 30 minutes; a failed question waits instead of pulling; «حدّث الرصيد» tries at once');

  // ── ٣) مهلة الطلبات ──
  const args=a.evalJs('window.__snsCreateClientArgs');
  assert.equal(typeof args?.[2]?.global?.fetch,'function','the client is created with the timeout fetch');
  const out=await a.evalJs(`(async()=>{
    window.__snsRequestTimeoutMs=40;const seen=[];
    window.fetch=(url,init)=>new Promise((ok,fail)=>{seen.push(String(url));if(/hang/.test(url))init.signal.addEventListener('abort',()=>fail(new DOMException('aborted','AbortError')));else setTimeout(()=>ok('done'),80);});
    const f=window.__snsCreateClientArgs[2].global.fetch,r=[];
    try{await f('https://x.supabase.co/rest/v1/rpc/hang',{});r.push('no timeout');}catch(e){r.push(e.code);}
    r.push(await f('https://x.supabase.co/auth/v1/token',{}));
    const outer=new AbortController();const p=f('https://x.supabase.co/rest/v1/hang',{signal:outer.signal});outer.abort();
    try{await p;}catch(e){r.push(e.name);}
    delete window.__snsRequestTimeoutMs;return r;})()`);
  assert.deepEqual(plain(out),['SNS_REQUEST_TIMEOUT','done','AbortError']);
  console.log('PASS a data request with no reply is cut after the timeout; sign-in requests are not cut; a caller abort still works');
  for(const x of apps)assert.deepEqual(x.errors,[]);
}finally{for(const x of apps)x.close();await pg.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
