// r154: جدول الصلاحيات في محل الأقمشة — الخادم نفسه بيرفض لو حد اتحايل وبعت كتابة مش من حقه،
// مش الشاشة بس. كل دور بيبعت نفس الحاجات بالظبط اللي الشاشة بتبعتها (sns_apply_changes_checked)، ومن غير الشاشة.
// المسموح لازم يعدّي، والممنوع لازم يترفض، والممنوع مايسيبش أي أثر في القاعدة.
const assert=require('node:assert/strict');const fs=require('node:fs/promises');const {randomUUID}=require('node:crypto');
const {ids,createAccountingDatabase,applyBatch}=require('./accounting-postgres-fixture');
const entry=(kind,data,base=null)=>({kind,local_id:data.id,data,base});
const batch=upserts=>({p_batch:randomUUID(),p_upserts:upserts,p_deletes:[],p_settings:null,p_settings_base:null});
(async()=>{const pg=await createAccountingDatabase();
  for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  await pg.exec(await fs.readFile('tools/fixtures/stock-reservations.sql.reference','utf8'));
  for(const f of ['sns-r75-stock-integrity.sql','sns-r76-supplier-finance.sql','sns-r117-cairo-date.sql','sns-r82-warehouse-availability.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
  const day=(await pg.query('select current_date::text d')).rows[0].d;
  const count=async()=>+(await pg.query('select count(*) n from public.v2_records where org_id=$1',[ids.mainShop])).rows[0].n;
  // ما يقدرش يتعمل غير من المالك أو المحاسب أو أمين المخزن، والكاشير بالذات لازم يترفض
  const n=()=>randomUUID().slice(0,8);
  const writes={
    'مورد جديد':()=>[entry('suppliers',{id:'s-'+n(),name:'مصنع المحلة',phone:'0120',balance:0})],
    'فاتورة شراء':()=>[entry('purchases',{id:'pu-'+n(),no:7,date:day,supplierId:'s1',total:500,items:[{pid:'fm',qty:1,price:500}],branch:'main'})],
    'مصروف':()=>[entry('expenses',{id:'e-'+n(),date:day,amount:50,note:'أكياس',acct:'cash'})],
    'تعديل إعدادات المخازن':()=>[entry('branches',{id:'b-'+n(),name:'مخزن جديد'})],
    'تحويل مخازن':()=>[entry('transfers',{id:'t-'+n(),date:day,from:'home',to:'main',items:[{pid:'fm',qty:1}]})],
  };
  // المحل فيه مخزنين ومورد وصنف، متسجلين من المالك
  await applyBatch(pg,ids.owner,ids.mainShop,batch([entry('branches',{id:'main',name:'الفرع الرئيسي'}),entry('branches',{id:'home',name:'مخزن البيت',storage:true}),
    entry('suppliers',{id:'s1',name:'مصنع',phone:'0120',balance:0})]));
  await applyBatch(pg,ids.owner,ids.mainShop,batch([entry('products',{id:'fm',name:'فوم أصفر',unit:'لوح',qty:10,bq:{main:8,home:2},cost:100,price:150})]));
  // الكاشير: لازم يترفض في كل دول، ومايتكتبش ولا سطر
  const before=await count();const refused=[];
  for(const [name,make] of Object.entries(writes)){
    const out=await applyBatch(pg,ids.cashier,ids.mainShop,batch(make())).then(()=>'accepted',e=>e.message);
    assert.notEqual(out,'accepted',`الخادم قبل «${name}» من الكاشير`);refused.push(name);}
  assert.equal(await count(),before,'الرفض لازم مايسيبش أي سطر');
  // الكاشير: المسموح له يعدّي (عميل جديد)
  await applyBatch(pg,ids.cashier,ids.mainShop,batch([entry('customers',{id:'c-cash',name:'ورشة الأمل',phone:'0110',balance:0})]));
  assert.equal(await count(),before+1,'الكاشير لازم يقدر يضيف عميل');
  // تعديل صنف موجود (السعر أو التكلفة) ممنوع على الكاشير
  const prod=(await pg.query("select data from public.v2_records where org_id=$1 and kind='products' and local_id='fm'",[ids.mainShop])).rows[0].data;
  const priceEdit=await applyBatch(pg,ids.cashier,ids.mainShop,batch([entry('products',{...prod,price:1,cost:0},prod)])).then(()=>'accepted',e=>e.message);
  const after=(await pg.query("select data from public.v2_records where org_id=$1 and kind='products' and local_id='fm'",[ids.mainShop])).rows[0].data;
  assert.ok(priceEdit!=='accepted'||(+after.price===150&&+after.cost===100),'الكاشير مايقدرش يغيّر سعر أو تكلفة صنف: '+JSON.stringify({priceEdit,after:{price:after.price,cost:after.cost}}));
  // أي حد مش عضو في المحل: كل حاجة مرفوضة، حتى العميل
  await assert.rejects(applyBatch(pg,ids.otherOwner,ids.mainShop,batch([entry('customers',{id:'c-x',name:'دخيل',phone:'0',balance:0})])),/FORBIDDEN|OWNER|MEMBER|denied|not a member/i);
  // المالك: نفس الحاجات تعدّي (يعني الرفض فوق بسبب الدور مش بسبب شكل الطلب)
  for(const [name,make] of Object.entries(writes))
    await applyBatch(pg,ids.owner,ids.mainShop,batch(make())).catch(e=>{throw new Error(`المالك اترفض في «${name}»: ${e.message}`);});
  console.log(`PASS r154 role refusals on the server: cashier refused ${refused.length} writes (${refused.join('، ')}) with nothing written, can still add a customer, cannot change price or cost; a non-member is refused; the owner can do all of them`);
  process.exit(0);
})().catch(e=>{console.error(e);process.exit(1);});
