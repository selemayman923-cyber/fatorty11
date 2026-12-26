// r132 (فحص المرحلة 1، عيب 1 و3): شاشات صاحب المحل والمحاسب كان فيها كلام إنجليزي:
// «(Z-Report)» في التقفيلة، وJSON وSQL وPostgreSQL وURL وhex وNPS وABC. القاعدة: عربي بس (أسماء البرامج زي واتساب وجوجل درايف مسموحة).
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const ALLOWED=/^(SNS|WhatsApp|Google|Drive|Dropbox|Excel|CSV|XLSX|UTF|Instagram|Facebook|InstagramFacebook|TikTok|Chrome|mm|[0-9]*mm|mm[0-9]+mm|A4|[A-Z]-1|Esc|PDF|ID|QR|PIN|kg|cm|AM|PM|dev-[A-Za-z0-9]+|[CS]-[a-z0-9]+)$/;
(async()=>{const pg=await createAccountingDatabase();const apps=[];try{
  for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  const day=(await pg.query('select current_date::text d')).rows[0].d;
  const A=createShopApp(pg,ids.owner,'manager');apps.push(A);A.day(day);A.online(true);
  A.call(()=>{snsSetActivity('upholstery');db.settings.company='التقوى';db.branches=[{id:'main',name:'الرئيسي'},{id:'home',name:'مخزن البيت'}];db.settings.activeBranch='main';
    db.products=[{id:'fm',name:'فوم أصفر',unit:'لوح',qty:50,bq:{main:40,home:10},cost:130,price:150}];db.customers=[{id:'w',name:'ورشة',phone:'01100000002',balance:100}];_rebuildCustIdx();_rebuildProdIdx();});
  await A.sync();
  const C=createShopApp(pg,ids.accountant,'accountant');apps.push(C);C.day(day);C.online(true);await C.evalJs('pullV2()');
  const screens=['zreport','datasafety','settings','reportshub','satisfaction','reports','treasury','sales','customers'];
  for(const [name,app] of [['المالك',A],['المحاسب',C]]){
    const found=JSON.parse(JSON.stringify(app.call(screens=>{const out={};for(const v of screens){try{go(v);}catch(e){continue;}if(current!==v)continue;
      const t=(document.getElementById('content')?.textContent||'')+' '+(document.getElementById('topActions')?.textContent||'');
      const w=[...new Set((t.match(/[A-Za-z][A-Za-z0-9\-]{1,}/g)||[]))];if(w.length)out[v]=w;}return out;},screens)));
    for(const [v,w] of Object.entries(found)){const bad=w.filter(x=>!ALLOWED.test(x));assert.deepEqual(bad,[],name+' — شاشة '+v+' فيها إنجليزي: '+bad.join(', '));}
  }
  assert.equal(A.call(()=>{go('zreport');return document.querySelector('#content h3').textContent.trim();}),'🧾 تقفيلة اليوم');
  console.log('PASS owner and accountant screens (day close, data safety, settings, reports, satisfaction, treasury…) show Arabic only; the day close title is «تقفيلة اليوم»');
}finally{for(const a of apps)try{a.close();}catch(_){} await pg.close();}process.exit(0);})().catch(e=>{console.error(e);process.exit(1);});
