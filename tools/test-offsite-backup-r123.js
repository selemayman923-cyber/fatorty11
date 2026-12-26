// r123 — نسخة احتياطية يومية برّه Supabase (مستودع GitHub خاص) ماتعتمدش على صاحب المحل.
// 1) ملف المحل اللي بيطلع من export-shops.sql هو نفسه بالظبط اللي البرنامج بينزّله من «نقاط الاسترجاع»، و«استرجاع نسخة» في البرنامج بيقراه.
// 2) التصدير قراءة بس (بيشتغل وقاعدة البيانات مقفولة للكتابة)، وقائمة الأنواع مطابقة للبرنامج.
// 3) لو المحل خسر بيانات (أو اختفى) النسخة بتترفض ومابتكتبش فوق النسخة الكويسة.
// 4) تجربة كاملة لـbackup.sh على Postgres حقيقي (pg_dump/psql) بأداة بديلة لـsupabase CLI: نسخة يومية، ونسخة شهرية كاملة، وملف لكل محل.
const assert=require('node:assert/strict'),fs=require('node:fs'),fsp=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process');
const plain=v=>JSON.parse(JSON.stringify(v));
const {ids,createAccountingDatabase,asActor}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const ROOT=path.join(__dirname,'..'),OFF=path.join(ROOT,'offsite-backup');
const delay=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
  const V=await import(path.join(OFF,'scripts/verify.mjs'));
  const exportSql=await fsp.readFile(path.join(OFF,'scripts/export-shops.sql'),'utf8');
  assert.doesNotMatch(exportSql.replace(/--.*$/gm,''),/\b(insert|update|delete|truncate|drop|alter|create|grant|revoke|merge|call)\b/i,'export-shops.sql only reads');

  const pg=await createAccountingDatabase();const apps=[];try{
    for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fsp.readFile('supabase/'+f,'utf8'));
    await pg.exec(await fsp.readFile('tools/fixtures/stock-reservations.sql.reference','utf8'));
    for(const f of ['sns-r75-stock-integrity.sql','sns-r76-supplier-finance.sql','sns-r117-cairo-date.sql'])await pg.exec(await fsp.readFile('supabase/'+f,'utf8'));
    await pg.exec(`create table auth.users(id uuid primary key, email text);
      insert into auth.users values ('${ids.owner}','owner@shop.test'),('${ids.otherOwner}','other@shop.test');`);
    const day=(await pg.query('select current_date::text d')).rows[0].d;
    const owner=createShopApp(pg,ids.owner,'manager');apps.push(owner);owner.day(day);owner.online(true);
    owner.call(day=>{snsSetActivity('upholstery');db.branches=[{id:'main',name:'الرئيسي'},{id:'home',name:'مخزن البيت'}];db.settings.activeBranch='main';
      db.suppliers=[{id:'s1',name:'مصنع المحلة\tخط ٢',phone:'01200000001',balance:0}];
      db.customers=[{id:'w1',name:'ورشة "الأمل"\nفرع ٢',phone:'01100000001',balance:0}];
      db.products=[{id:'a1',name:'قطيفة',unit:'متر',cat:'أقمشة',qty:40,bq:{main:30,home:10},cost:80,price:140,upholstery:{kind:'fabric',family:'قطيفة',color:'بيج',roll:'A-1',widthCm:140}},
        {id:'gl',name:'غرا \\ لاصق',unit:'علبة',qty:50,bq:{main:50,home:0},cost:45,price:70}];
      db.cash=[{id:'open',type:'in',amount:1000,desc:'رصيد أول',date:today(),acct:'cash'}];db.settings.fabricLowAt=7;_rebuildCustIdx();_rebuildProdIdx();
      window.confirmBox=async()=>true;window.fatAskAccount=async()=>'cash';},day);
    await owner.sync();
    owner.call(()=>{go('pos');cart=[];posTap('gl');cart.at(-1).qty=3;renderCart();const p=document.getElementById('posPay');p.value='cash';p.dispatchEvent(new Event('change',{bubbles:true}));posCheckout();try{closeModal();}catch(_){}});
    await owner.evalJs('snsWaitForSync(CURRENT_ORG)');await owner.sync();

    // التصدير وقاعدة البيانات مقفولة للكتابة
    await pg.exec('set default_transaction_read_only = on');
    const results=await pg.exec(exportSql);
    await pg.exec('set default_transaction_read_only = off');
    const exportText=results.filter(r=>r.rows.length).flatMap(r=>r.rows.map(row=>Object.values(row)[0])).join('\n')+'\n';
    const built=V.buildShops(exportText,null);
    const dbCount=+(await pg.query('select count(*) n from public.v2_records where org_id=$1',[ids.mainShop])).rows[0].n;
    assert.ok(dbCount>=6,'the shop has records');
    assert.equal(built.shops[ids.mainShop].records,dbCount);
    assert.equal(built.shops[ids.mainShop].owner,'owner@shop.test');
    assert.deepEqual(Object.keys(built.shops).sort(),[ids.mainShop,ids.otherShop].sort(),'every shop gets a file');
    assert.deepEqual(V.V2_KINDS,plain(owner.evalJs('V2_KINDS')),'kinds list matches the app');

    // نفس ملف «نقاط الاسترجاع» في البرنامج بالظبط
    const envelope=await asActor(pg,ids.owner,async tx=>{await tx.query('select public.sns_create_org_backup($1)',[ids.mainShop]);
      return (await tx.query('select data from public.sns_org_backups where org_id=$1 order by day desc limit 1',[ids.mainShop])).rows[0].data;});
    const appFile=plain(owner.call(({e,org})=>snsBackupPayload(e,org),{e:envelope,org:ids.mainShop}));
    const ourFile=JSON.parse(built.files[ids.mainShop+'.json']);
    assert.deepEqual(ourFile,appFile,'off-site shop file == the app\'s own restore-point download');
    assert.equal(ourFile.customers[0].name,'ورشة "الأمل"\nفرع ٢','tabs, quotes, new lines and backslashes survive');
    assert.equal(ourFile.suppliers[0].name,'مصنع المحلة\tخط ٢');
    console.log(`PASS the daily shop file (${dbCount} records) is read-only to make, identical to the app's own «نقاط الاسترجاع» download, and covers every shop`);

    // «استرجاع نسخة» في جهاز جديد
    const fresh=createShopApp(pg,ids.owner,'manager');apps.push(fresh);
    fresh.call(data=>{CURRENT_ORG=null;V2_READY=false;makeSnapshot=async()=>true;go=()=>{};db.sales=[];db.products=[];
      restoreFullBackup({files:[new File([JSON.stringify(data)],'backup.json')]});},ourFile);
    for(let i=0;i<80&&!fresh.evalJs('db.sales.length');i++)await delay(25);
    const pick=app=>plain(app.call(()=>({sales:db.sales.map(s=>[s.no,s.total]),products:db.products.map(p=>[p.id,p.qty,p.bq]),customers:db.customers.map(c=>c.name),cash:cashBalance(),low:db.settings.fabricLowAt})));
    assert.deepEqual(pick(fresh),pick(owner),'restored on a new device: same sales, stock per warehouse, customers, cash and settings');
    console.log('PASS «استرجاع نسخة» in the app restores the off-site file on a new device: same sales, stock per warehouse, customers, cash and settings');

    // الحارس: محل خسر بيانات أو اختفى
    const prev={shops:{[ids.mainShop]:{owner:'owner@shop.test',records:dbCount*2},[ids.otherShop]:{owner:'other@shop.test',records:0}}};
    assert.throws(()=>V.buildShops(exportText,prev),/SNS_BACKUP_SHRANK: shop owner@shop.test went from/);
    const gone=exportText.split('\n').filter(l=>!l.startsWith(ids.mainShop)).join('\n');
    assert.throws(()=>V.buildShops(gone,{shops:{[ids.mainShop]:{owner:'owner@shop.test',records:dbCount}}}),/SNS_BACKUP_SHRANK: shop owner@shop.test is missing/);
    assert.throws(()=>V.buildShops('',null),/SNS_BACKUP_SHRANK: no shops/);
    assert.equal(V.buildShops(exportText,{shops:{[ids.mainShop]:{records:Math.ceil(dbCount/0.8)}}}).shops[ids.mainShop].records,dbCount,'a small drop (deleting a few records) is fine');
    assert.ok(V.buildShops(exportText,prev,{acceptShrink:true}).problems.length,'the owner can accept a real drop on a manual run');
    const twice=exportText.trim()+'\n'+exportText.trim().split('\n')[0];
    assert.throws(()=>V.buildShops(twice,null),/exported twice/);
    const cut=exportText.split('\n');cut[0]=cut[0].slice(0,Math.floor(cut[0].length/2));
    assert.throws(()=>V.buildShops(cut.join('\n'),null));
    console.log('PASS a backup where a shop lost more than 20% of its records, vanished, or came out broken is refused, so it never replaces the last good copy');
  }finally{for(const a of apps)try{a.close();}catch(_){} await pg.close();}

  // تجربة كاملة على Postgres حقيقي
  const bin='/usr/lib/postgresql/16/bin';
  const canRun=fs.existsSync(bin+'/initdb')&&process.getuid?.()===0&&cp.spawnSync('id',['postgres']).status===0;
  if(!canRun){console.log('SKIP real Postgres run (needs root and a local postgres user)');process.exit(0);}
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'sns-offsite-'));fs.chmodSync(tmp,0o777);
  const data=path.join(tmp,'pgdata'),sock=tmp,port='55439';
  const asPg=(cmd,args,opts={})=>cp.execFileSync('runuser',['-u','postgres','--',cmd,...args],{encoding:'utf8',...opts});
  asPg(bin+'/initdb',['-D',data,'-A','trust','-U','postgres','--no-sync'],{stdio:'ignore'});
  asPg(bin+'/pg_ctl',['-D',data,'-o',`-k ${sock} -p ${port} -c listen_addresses=''`,'-w','start'],{stdio:'ignore'});
  const url=`postgresql://postgres@/postgres?host=${sock}&port=${port}`;
  try{
    const psql=sql=>cp.execFileSync('psql',[url,'-X','-q','-v','ON_ERROR_STOP=1','-c',sql],{encoding:'utf8'});
    psql(`create schema auth; create table auth.users(id uuid primary key, email text);
      create table public.orgs(id uuid primary key, owner_id uuid, name text);
      create table public.v2_records(id uuid primary key default gen_random_uuid(), org_id uuid, kind text, local_id text, data jsonb, updated_at timestamptz default now());
      create table public.v2_settings(user_id uuid primary key, org_id uuid, data jsonb, updated_at timestamptz default now());
      create table public.sns_org_backups(org_id uuid, day date, data jsonb, primary key(org_id,day));
      create table public.v2_backups(id serial primary key, data jsonb);
      create table public.sns_r119_deleted_shops(id serial primary key, data jsonb);
      insert into auth.users values ('${ids.owner}','owner@shop.test');
      insert into public.orgs values ('${ids.mainShop}','${ids.owner}','محلي');
      insert into public.v2_settings values ('${ids.owner}','${ids.mainShop}','{"settings":{"fabricLowAt":7},"seq":{"sales":3}}');
      insert into public.v2_records(org_id,kind,local_id,data) select '${ids.mainShop}','products','p'||g, jsonb_build_object('id','p'||g,'name',E'قماش\\t'||g||E'\\n"x"\\\\','qty',g) from generate_series(1,40) g;
      insert into public.v2_records(org_id,kind,local_id,data) select '${ids.mainShop}','sales','s'||g, jsonb_build_object('id','s'||g,'no',g,'total',g*10) from generate_series(1,25) g;
      insert into public.sns_org_backups values ('${ids.mainShop}','2026-12-01','{"format":"sns-org-backup-v1"}');
      insert into public.v2_backups(data) values ('{"old":1}'),('{"old":2}');`);
    // بديل لـsupabase CLI بنفس الأوامر اللي في backup.sh
    const shim=path.join(tmp,'supabase');
    fs.writeFileSync(shim,`#!/usr/bin/env bash
set -euo pipefail
[ "$1 $2" = "db dump" ] || exit 9; shift 2
url="" file="" mode=schema ex=()
while [ $# -gt 0 ]; do case "$1" in
  --remote=*) url="\${1#--remote=}";; -f) file="$2"; shift;; --role-only) mode=roles;; --data-only) mode=data;; --use-copy) ;;
  -x) ex+=(--exclude-table-data "$2"); shift;; *) echo "unknown $1"; exit 9;; esac; shift; done
case $mode in
  roles) echo "-- roles" > "$file";;
  schema) pg_dump "$url" --schema-only --quote-all-identifiers > "$file";;
  data) pg_dump "$url" --data-only --quote-all-identifiers "\${ex[@]}" > "$file";;
esac
`);fs.chmodSync(shim,0o755);
    const repo=path.join(tmp,'repo');fs.mkdirSync(repo);
    fs.cpSync(path.join(OFF,'scripts'),path.join(repo,'scripts'),{recursive:true});
    const git=(...a)=>cp.execFileSync('git',['-C',repo,'-c','user.name=t','-c','user.email=t@t',...a],{encoding:'utf8'});
    git('init','-q');git('add','-A');git('commit','-qm','init');
    const run=(extra={})=>cp.spawnSync('bash',['scripts/backup.sh'],{cwd:repo,encoding:'utf8',env:{...process.env,SUPABASE_DB_URL:url,SUPABASE_BIN:shim,...extra}});
    let r=run();assert.equal(r.status,0,r.stdout+r.stderr);
    const m=JSON.parse(fs.readFileSync(path.join(repo,'latest/manifest.json'),'utf8'));
    assert.equal(m.tables['public.v2_records'],65);assert.equal(m.shops[ids.mainShop].records,65);assert.equal(m.shops[ids.mainShop].owner,'owner@shop.test');
    assert.equal(m.tables['public.v2_backups'],undefined,'daily copy leaves the big archives out');
    assert.equal(m.full.tables['public.v2_backups'],2,'the monthly full copy has them');assert.equal(m.full.tables['public.sns_org_backups'],1);
    const shop=JSON.parse(fs.readFileSync(path.join(repo,'shops',ids.mainShop+'.json'),'utf8'));
    assert.equal(shop.products.length,40);assert.equal(shop.sales.length,25);assert.equal(shop.settings.fabricLowAt,7);assert.equal(shop.products[0].name,'قماش\t1\n"x"\\');
    assert.ok(!fs.existsSync(path.join(repo,'latest/shops-export.tsv')));
    const month=new Date().toISOString().slice(0,7);assert.ok(fs.existsSync(path.join(repo,'monthly',month+'-data-full.sql.gz')));
    git('add','-A');git('commit','-qm','backup 1');
    // اليوم التاني: من غير نسخة كاملة تاني في نفس الشهر
    r=run();assert.equal(r.status,0,r.stdout+r.stderr);
    assert.equal(JSON.parse(fs.readFileSync(path.join(repo,'latest/manifest.json'),'utf8')).full,undefined,'one full copy a month');
    git('add','-A');git('commit','-qm','backup 2',"--allow-empty");
    const good=fs.readFileSync(path.join(repo,'shops',ids.mainShop+'.json'),'utf8');
    // البيانات اتمسحت من الخادم → النسخة بتترفض والملف الكويس زي ما هو في المستودع
    psql(`delete from public.v2_records where kind='products'`);
    r=run();assert.notEqual(r.status,0);assert.match(r.stdout,/::error::SNS_BACKUP_SHRANK: shop owner@shop.test went from 65 to 25 records/);
    assert.equal(git('show','HEAD:shops/'+ids.mainShop+'.json'),good,'the last good copy is untouched in the repository');
    r=run({ACCEPT_SHRINK:'true'});assert.equal(r.status,0,'a manual run can accept a real drop');
    console.log('PASS full run of backup.sh on real Postgres: daily copy, one full copy a month with the archives, one restore file per shop; a wiped database is refused and the last good copy stays');
  }finally{
    try{asPg(bin+'/pg_ctl',['-D',data,'-m','immediate','stop'],{stdio:'ignore'});}catch(_){}
    fs.rmSync(tmp,{recursive:true,force:true});
  }
  process.exit(0);
})().catch(e=>{console.error(e);process.exit(1);});
