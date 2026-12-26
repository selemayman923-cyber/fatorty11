// r119 — حارس دائم ضد حادثة 21 ديسمبر: أي رفض بالكود 40001 بيخلّي الخادم (PostgREST) يعيد الطلب لوحده للأبد
// ويملا الاتصالات والمعالج. الاختبار ده بيوقف أي نسخة فيها الكود ده في أي ملف خادم أو ملف اختبار شبه الخادم،
// وبيتأكد على PGlite إن الدوال بعد التركيب مافيهاش الكود ده، وإن سؤال الفحص قبل النسخة بيطلع فاضي،
// وإن شاشة الاشتراكات بتعرف رسالة «المعاينة قديمة» من نصها مش من الكود القديم.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {createAccountingDatabase}=require('./accounting-postgres-fixture');
const root=path.join(__dirname,'..');
const RETRY=/errcode\s*=\s*'40001'/i;
(async()=>{
  // ١) كل ملفات الخادم وملفات الاختبار اللي بتمثّله
  const files=[];
  const walk=dir=>{for(const e of fs.readdirSync(dir,{withFileTypes:true})){const p=path.join(dir,e.name);
    if(e.isDirectory())walk(p);else if(/\.(sql|reference|ts|js)$/.test(e.name))files.push(p);}};
  walk(path.join(root,'supabase'));walk(path.join(root,'tools','fixtures'));
  const bad=files.flatMap(f=>fs.readFileSync(f,'utf8').split('\n').map((l,i)=>RETRY.test(l)?path.relative(root,f)+':'+(i+1):null).filter(Boolean));
  assert.deepEqual(bad,[],'errcode 40001 makes the server retry forever; use P0001 (the default) instead');
  console.log(`PASS no server file raises errcode 40001 (${files.length} files checked)`);

  // ٢) على قاعدة حقيقية بعد تركيب الملفات: سؤال الفحص قبل النسخة فاضي
  const pg=await createAccountingDatabase();
  try{
    for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])
      await pg.exec(fs.readFileSync(path.join(root,'supabase',f),'utf8'));
    await pg.exec(fs.readFileSync(path.join(root,'tools','fixtures','stock-reservations.sql.reference'),'utf8')).catch(()=>{});
    const preflight=fs.readFileSync(path.join(root,'supabase','sns-release-preflight.sql'),'utf8');
    const q=preflight.match(/SELECT p\.oid::regprocedure AS function_that_makes_server_retry[\s\S]*?ORDER BY 1;/);
    assert.ok(q,'the release preflight asks about 40001');
    assert.deepEqual((await pg.query(q[0])).rows,[]);
    // والسؤال نفسه بيلاقي الدالة لو حد رجّعها
    await pg.exec(`create function public.sns_r119_probe() returns void language plpgsql as $$ begin raise exception 'X' using errcode = '40001'; end $$;`);
    assert.equal((await pg.query(q[0])).rows.length,1,'the preflight catches a function that would retry');
    console.log('PASS the release preflight finds no retrying function after install, and catches one when it exists');
  }finally{await pg.close();}

  // ٣) شاشة الاشتراكات: الرسالة بتتعرف من نصها
  const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
  const branch=html.match(/output\.textContent=\((error\?\.code==='40001'\|\|)?\/SNS_BILLING_\(PREVIEW_STALE\|CHANGED\)\/\.test\(String\(error\?\.message\|\|''\)\)\)\?L\('الاشتراك اتغيّر/);
  assert.ok(branch,'billing preview stale message is recognised by its text');
  console.log('PASS the billing screen recognises a stale preview by its message (works with P0001)');
})().catch(e=>{console.error(e);process.exit(1);});
