// r117 — دين فني: «مطابقة وتعديل الأرصدة» (snsPBApply) كان بيعمل save() ويرفض لو فيه مزامنة شغالة ساعتها،
// بدل ما يستناها زي «تصفية / تسوية الحساب» (r116). على خادم حقيقي (PGlite).
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const plain=v=>JSON.parse(JSON.stringify(v));
(async()=>{
  const pg=await createAccountingDatabase();const apps=[];
  try{
    for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
    const serverDay=(await pg.query('select current_date::text as d')).rows[0].d;
    const owner=createShopApp(pg,ids.owner,'manager');apps.push(owner);owner.day(serverDay);owner.online(true);
    owner.call(()=>{db.customers=[{id:'w1',name:'ورشة الأمل',phone:'01100000001',balance:0},{id:'w2',name:'ورشة النور',phone:'01100000002',balance:0}];_rebuildCustIdx();});
    await owner.sync();
    owner.call(()=>{snsPBSetup('customers','w1');document.getElementById('snsPBDue').value='750';document.getElementById('snsPBCredit').value='0';
      document.getElementById('snsPBMode').value='replace';document.getElementById('snsPBCounter').value='3350';document.getElementById('snsPBRef').value='R117-PB-1';});
    await owner.evalJs('snsPBReview()');
    assert.equal(owner.call(()=>document.getElementById('snsPBApply').hidden),false,'preview ready');
    // تعديل تاني على جهاز المالك بيبدأ مزامنة، والمالك داس «اعتماد» وهي لسه شغالة
    owner.call(()=>{findCustomer('w2').phone='01100000099';
      // نت بطيء: رفع المزامنة بياخد ثانية ونص
      const rpc=sb.rpc.bind(sb);sb.rpc=async(name,args)=>{if(name==='sns_apply_changes_checked')await new Promise(r=>setTimeout(r,1500));return rpc(name,args);};});
    const running=owner.evalJs('save()');
    assert.equal(owner.call(()=>!!window._syncLock),true,'a sync is running');
    await owner.evalJs("snsPBApply(document.getElementById('snsPBApply'))");
    await running;await owner.sync();
    const toast=owner.call(()=>document.getElementById('toast')?.textContent||'');
    assert.doesNotMatch(toast,/أكمل مزامنة/,toast);
    const srv=plain((await pg.query("select local_id,(data->>'balance')::numeric b,data->>'phone' p from public.v2_records where org_id=$1 and kind='customers' order by local_id",[ids.mainShop])).rows);
    assert.deepEqual(srv.map(r=>[r.local_id,+r.b,r.p]),[['w1',750,'01100000001'],['w2',0,'01100000099']],JSON.stringify(srv));
    assert.equal(owner.call(()=>findCustomer('w1').balance),750);
    assert.match(owner.call(()=>document.getElementById('snsPBResults').textContent),/تم تأكيد العملية على الخادم/);
    console.log('PASS «اعتماد وقيد الأرصدة» pressed while a sync is running waits for it and posts (w1 = 750 on the server, the other edit synced too)');
  }finally{for(const a of apps)try{a.close();}catch(_){}}
})().catch(e=>{console.error(e);process.exit(1);});
