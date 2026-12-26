// r132 (فحص المرحلة 1، عيب 4): جهاز الموظف كان بيسأل الخادم عن «الجملة» مع كل دخول، والميزة مش متركبة → خطأ 404 في لوجز Supabase.
// دلوقتي: لو الخادم قال إن الدالة مش موجودة، الجهاز مايسألش تاني لمدة يوم. ولو الميزة موجودة بيشتغل زي الأول.
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const tick=()=>new Promise(r=>setTimeout(r,20));
(async()=>{const pg=await createAccountingDatabase();const apps=[];try{
  for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  const day=(await pg.query('select current_date::text d')).rows[0].d;
  const A=createShopApp(pg,ids.owner,'manager');apps.push(A);A.day(day);A.online(true);A.call(()=>{db.branches=[{id:'main',name:'الرئيسي'}];db.settings.activeBranch='main';});await A.sync();
  const K=createShopApp(pg,ids.cashier,'cashier');apps.push(K);K.day(day);K.online(true);await K.evalJs('pullV2()');
  const probe=async(reply)=>{K.call(reply=>{window.SNSWholesale=window.SNSWholesale||{};window.__calls=window.__calls||0;
      const real=sb.rpc.bind(sb);sb.rpc=(name,args)=>name==='sns_wholesale_status'?(window.__calls++,Promise.resolve(reply)):real(name,args);
      snsWholesaleDiscovery={};snsDiscoverWholesale();},reply);await tick();return K.call(()=>({calls:window.__calls,visible:snsWholesaleVisible()}));};
  const missing={data:null,error:{code:'PGRST202',message:'Could not find the function public.sns_wholesale_status(p_org) in the schema cache'}};
  assert.equal((await probe(missing)).calls,1,'first login asks once');
  assert.equal((await probe(missing)).calls,1,'next login the same day does not ask again');
  assert.equal((await probe(missing)).calls,1);
  // بعد يوم بيسأل تاني، ولو الميزة اتركبت بتشتغل
  K.call(()=>{for(const k of Object.keys(localStorage))if(k.startsWith('snsWholesaleMissing:'))localStorage.setItem(k,String(Date.now()-2*864e5));});
  const on=await probe({data:{enabled:true},error:null});assert.equal(on.calls,2,'asks again after a day');assert.equal(on.visible,true,'and turns wholesale on when it exists');
  console.log('PASS a staff device stops asking about the wholesale feature for a day when the server says it is not installed (no more 404s), and still turns it on when it exists');
}finally{for(const a of apps)try{a.close();}catch(_){} await pg.close();}process.exit(0);})().catch(e=>{console.error(e);process.exit(1);});
