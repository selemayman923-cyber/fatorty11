// r138 (المرحلة 4 — رسايل الأخطاء): أي رفض من الخادم (SNS_*) مش متعامل معاه كان بيعدّي من غير ولا كلمة للمستخدم.
// دلوقتي كل كود في ملفات الخادم ليه جملة عربي: إيه اللي حصل، وإن التغيير محفوظ على الجهاز لو ده الحال، وتعمل إيه. ومرة كل 10 دقايق لنفس السبب.
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
(async()=>{const pg=await createAccountingDatabase();const apps=[];try{
  for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  const day=(await pg.query('select current_date::text d')).rows[0].d;
  const A=createShopApp(pg,ids.owner,'manager');apps.push(A);A.day(day);A.online(true);A.call(()=>{db.branches=[{id:'main',name:'الرئيسي'}];db.settings.activeBranch='main';});await A.sync();
  const codes=new Set();
  for(const f of (await fs.readdir('supabase')).filter(f=>f.endsWith('.sql')))for(const m of (await fs.readFile('supabase/'+f,'utf8')).matchAll(/raise exception '(SNS_[A-Z_]+)/g))codes.add(m[1]);
  assert.ok(codes.size>80);
  const texts=JSON.parse(JSON.stringify(A.call(codes=>Object.fromEntries(codes.map(c=>[c,snsServerErrorText(c)])),[...codes])));
  for(const [code,text] of Object.entries(texts)){
    assert.ok(text.length>20,code);assert.doesNotMatch(text,/[A-Za-z]/,code+' has English: '+text);
    assert.match(text,/(اطلب|راجع|دوس|افتح|كلّم|حدّث|حاول)/,code+' says what to do');
  }
  console.log('PASS every one of the '+codes.size+' server error codes has an Arabic message that says what happened and what to do');
  // رفض حقيقي في المزامنة بيطلع رسالة مرة واحدة
  A.call(()=>{window.__toasts=[];const t=window.toast;window.toast=(m,...a)=>{window.__toasts.push(String(m));return t(m,...a);};window.__realSync=syncV2;syncV2=async()=>{throw new Error('SNS_STOCK_NEGATIVE_OR_INVALID');};});
  await A.evalJs('save()');await A.evalJs('save()');
  const shown=A.call(()=>window.__toasts.filter(t=>/رصيد صنف كان هيبقى بالسالب/.test(t)).length);
  assert.equal(shown,1,'shown once, not on every retry');
  assert.match(A.call(()=>window.__toasts.find(t=>/بالسالب/.test(t))),/التغيير محفوظ على الجهاز\. دوس «حدّث الرصيد» وراجع الكمية\./);
  // الأكواد اللي ليها رسالة قبل كده مابتتكررش
  A.call(()=>{window.__toasts=[];syncV2=async()=>{throw new Error('SNS_ACCOUNTING_PERIOD_LOCKED');};});await A.evalJs('save()');
  assert.equal(A.call(()=>window.__toasts.length),1,'the existing message only');
  A.call(()=>{syncV2=window.__realSync;V2_CONFLICT_ORG=null;});
  console.log('PASS a real rejection during sync shows its Arabic message once (not on every retry); codes that already had a message are not doubled');
}finally{for(const a of apps)try{a.close();}catch(_){} await pg.close();}process.exit(0);})().catch(e=>{console.error(e);process.exit(1);});
