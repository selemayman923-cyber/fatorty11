// r117 — دين فني «تاريخ الخادم»: sns_apply_party_balances كانت بتقارن بـcurrent_date (UTC)، فبين 12 و2 الفجر بتوقيت القاهرة
// كانت بترفض تاريخ النهارده. الساعة على PGlite مش بتتثبت، فبنحاكي «الساعة 00:30 القاهرة على خادم UTC» بجلسة توقيتها يوم ورا القاهرة
// (current_date بيمشي بتوقيت الجلسة) — نفس اللي بيحصل في الإنتاج بالظبط. والعكس (جلسة قدّام القاهرة) لما الساعة متأخرة.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),{execSync}=require('node:child_process');
const {ids,createAccountingDatabase,asActor}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const cairoDay=(shift=0)=>{const d=new Date(Date.now()+shift*864e5);return new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Cairo',year:'numeric',month:'2-digit',day:'2-digit'}).format(d);};
const cairoHour=+new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Cairo',hour:'2-digit',hour12:false}).format(new Date());
(async()=>{
  const pg=await createAccountingDatabase();const apps=[];
  try{
    // الخادم زي الإنتاج قبل r117: org-party-balances.sql القديم (من r116)
    const oldSql=execSync('git show 9485944:supabase/org-party-balances.sql',{encoding:'utf8'});
    assert.match(oldSql,/p_date>current_date/);
    for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
    await pg.exec(oldSql);
    await pg.exec(await fs.readFile('supabase/sns-r72-staff-finance-compat.sql','utf8'));
    const preflight=async()=>Object.fromEntries((await pg.query(await fs.readFile('supabase/sns-r117-preflight.sql','utf8'))).rows.map(r=>[r.check_name,r.ok]));
    let pf=await preflight();
    for(const [k,v] of Object.entries(pf))if(!k.startsWith('معلومة'))assert.equal(v,true,'preflight '+k);
    assert.equal(pf['معلومة: r117 already installed'],false);
    console.log('PASS preflight on the r116 server: every check ok, r117 not installed yet');

    const owner=createShopApp(pg,ids.owner,'manager');apps.push(owner);owner.day(cairoDay());owner.online(true);
    owner.call(()=>{db.customers=[];for(let i=1;i<=6;i++)db.customers.push({id:'c'+i,name:'ورشة '+i,phone:'0110000000'+i,balance:0});_rebuildCustIdx();});
    await owner.sync();
    let n=0;
    const apply=(date,tz)=>asActor(pg,ids.owner,async tx=>{await tx.exec(`set local timezone to '${tz}'`);n++;
      return (await tx.query('select public.sns_apply_party_balances($1::uuid,$2,$3::date,$4,$5,$6,$7::jsonb) as d',
        [ids.mainShop,'customers',date,'R117-TEST-'+n,'opening',null,JSON.stringify([{id:'c'+n,due:100,credit:0,expected:0,expectedRef:''}])])).rows[0].d;})
      .then(()=>'ok',e=>/SNS_BALANCE_INVALID/.test(e.message)?'INVALID':e.message);
    // جلسة متأخرة عن القاهرة بيوم (زي UTC الساعة 00:30 القاهرة)، أو متقدمة عنها بيوم لو الساعة دلوقتي متأخرة
    const lagging=cairoHour<14,tz=lagging?'Etc/GMT+12':'Etc/GMT-14';
    const sessionDay=(await asActor(pg,ids.owner,async tx=>{await tx.exec(`set local timezone to '${tz}'`);return (await tx.query('select current_date::text d')).rows[0].d;}));
    assert.notEqual(sessionDay,cairoDay(),'the emulated server day must differ from Cairo');
    if(lagging){
      assert.equal(await apply(cairoDay(),tz),'INVALID','old server must refuse Cairo today when its own day is behind');
      console.log(`PASS reproduced the bug: with the server day ${sessionDay} behind Cairo ${cairoDay()} (00:30 Cairo on a UTC server), the old function refuses today`);
    }else{
      assert.equal(await apply(cairoDay(1),tz),'ok','old server accepts Cairo tomorrow when its own day is ahead');
      console.log(`PASS reproduced the bug the other way: with the server day ${sessionDay} ahead of Cairo, the old function accepts tomorrow`);
    }

    // الجهاز (قبل تركيب الـSQL): تاريخ الجهاز قدّام الخادم بيوم → snsPartyBalancesRpc بتعيد بتاريخ الخادم وتنجح (نفس سلوك r116)
    const utcDay=new Date().toISOString().slice(0,10),ahead=new Date(Date.parse(utcDay)+864e5).toISOString().slice(0,10);
    owner.day(utcDay);
    const r=await owner.evalJs(`snsPartyBalancesRpc({p_org:CURRENT_ORG,p_kind:'customers',p_reference:'R117-CLIENT',p_mode:'opening',p_counterpart:null,
      p_rows:[{id:'c6',due:50,credit:0,expected:0,expectedRef:''}]},'${ahead}').then(r=>({error:(r.error&&r.error.message)||null,lag:!!window._snsServerDateLag}))`);
    assert.deepEqual(JSON.parse(JSON.stringify(r)),{error:null,lag:true});
    const posted=(await pg.query("select data->>'date' d from public.v2_records where org_id=$1 and kind='partyBalanceHistory' and data->>'ref'='R117-CLIENT'",[ids.mainShop])).rows[0].d;
    assert.equal(posted,utcDay);owner.day(cairoDay());
    console.log('PASS on a server without r117, a device a day ahead of the server still posts (retries with the server day '+utcDay+')');

    const install=async()=>pg.exec(await fs.readFile('supabase/sns-r117-cairo-date.sql','utf8'));
    await install();await install();
    pf=await preflight();assert.equal(pf['معلومة: r117 already installed'],true);
    for(const [k,v] of Object.entries(pf))if(!k.startsWith('معلومة'))assert.equal(v,true,'preflight after '+k);
    for(const zone of [tz,'UTC']){
      assert.equal(await apply(cairoDay(),zone),'ok',`Cairo today accepted (${zone})`);
      assert.equal(await apply(cairoDay(1),zone),'INVALID',`Cairo tomorrow refused (${zone})`);
    }
    console.log('PASS after sns-r117-cairo-date.sql (installed twice): Cairo today is accepted and Cairo tomorrow refused, whatever the server clock zone');

    await pg.exec(await fs.readFile('supabase/sns-r117-rollback.sql','utf8'));await pg.exec(await fs.readFile('supabase/sns-r117-rollback.sql','utf8'));
    const def=(await pg.query("select pg_get_functiondef('public.sns_apply_party_balances(uuid,text,date,text,text,text,jsonb)'::regprocedure) d")).rows[0].d;
    assert.match(def,/p_date>current_date/);assert.doesNotMatch(def,/Africa\/Cairo/);
    assert.equal(def.replace(/\s+/g,' ').includes(oldSql.match(/create or replace function public\.sns_apply_party_balances[\s\S]*?\$\$;/)[0].split('as $$')[1].slice(0,400).replace(/\s+/g,' ').trim().slice(0,200)),true);
    await install();
    console.log('PASS rollback (twice) restores the old check exactly; installing again works');

    // الملف الأصلي org-party-balances.sql نفسه بقى بتاريخ القاهرة (تركيبة جديدة من الصفر)
    const fresh=await fs.readFile('supabase/org-party-balances.sql','utf8');
    assert.match(fresh,/p_date>\(statement_timestamp\(\) at time zone 'Africa\/Cairo'\)::date/);assert.doesNotMatch(fresh,/current_date/);
    console.log('PASS org-party-balances.sql itself now uses the Cairo date for fresh installs');
  }finally{for(const a of apps)try{a.close();}catch(_){}}
})().catch(e=>{console.error(e);process.exit(1);});
