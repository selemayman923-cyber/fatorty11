// r119 — النسخ الاحتياطي اليومي من جوه قاعدة البيانات (بدل نداء دالة على النت بتستنى 5 ثواني وتسيبها).
// على PGlite بـcron بديل وauth.role() بتعريف Supabase: preflight، وتثبيت مرتين، ونسخة لكل محل حالًا،
// وفشل محل واحد بيلغي التثبيت كله، والكاشير/المستخدم مايقدرش يشغّلها، والرجوع بيرجّع المهمة القديمة بالظبط.
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const {ids,createAccountingDatabase,asActor}=require('./accounting-postgres-fixture');
const plain=v=>JSON.parse(JSON.stringify(v));
const OLD="select net.http_post(url:='https://example.functions.supabase.co/daily-backup', headers:=jsonb_build_object('Authorization','Bearer sb_secret_X'))";
const setup=async()=>{
  const pg=await createAccountingDatabase();
  await pg.exec(`
    create or replace function auth.role() returns text language sql stable as $$
      select coalesce(nullif(current_setting('request.jwt.claim.role', true), ''),
        (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'))::text $$;
    create schema if not exists cron;
    create table cron.job(jobid bigserial primary key, jobname text unique, schedule text, command text, active boolean default true);
    create function cron.schedule(p_name text, p_schedule text, p_command text) returns bigint language sql as $$
      insert into cron.job(jobname,schedule,command) values (p_name,p_schedule,p_command)
      on conflict (jobname) do update set schedule=excluded.schedule, command=excluded.command returning jobid $$;
    create function cron.unschedule(p_id bigint) returns boolean language sql as $$ delete from cron.job where jobid=p_id returning true $$;
    insert into cron.job(jobname,schedule,command) values ('fatorty-daily-backup','0 2 * * *',$1);`.replace('$1',"'"+OLD.replace(/'/g,"''")+"'"));
  return pg;
};
const jobs=async pg=>plain((await pg.query('select jobname,schedule,command from cron.job order by jobname')).rows);
(async()=>{
  let pg=await setup();
  const file=f=>fs.readFile('supabase/'+f,'utf8');
  const preflight=async()=>Object.fromEntries((await pg.query(await file('sns-r119-backup-preflight.sql'))).rows.map(r=>[r.check_name,r.ok]));
  let pf=await preflight();
  for(const [k,v] of Object.entries(pf))if(!k.startsWith('معلومة'))assert.equal(v,true,'preflight: '+k);
  assert.equal(pf['معلومة: old internet backup job (fatorty-daily-backup) is still scheduled'],true);
  const orgs=+(await pg.query('select count(*) c from public.orgs')).rows[0].c;
  await pg.query("delete from public.sns_org_backups");
  await pg.exec(await file('sns-r119-backup.sql'));await pg.exec(await file('sns-r119-backup.sql'));
  assert.deepEqual(await jobs(pg),[{jobname:'sns-daily-backup',schedule:'0 2 * * *',command:'select public.sns_backup_all_shops()'}]);
  const today=plain((await pg.query("select count(distinct org_id) c from public.sns_org_backups where day=(statement_timestamp() at time zone 'UTC')::date")).rows[0]).c;
  assert.equal(+today,orgs,'a backup for every shop right away');
  const data=plain((await pg.query('select data from public.sns_org_backups where org_id=$1',[ids.mainShop])).rows[0].data);
  assert.equal(data.format,'sns-org-backup-v1');
  pf=await preflight();assert.equal(pf['معلومة: r119 backup already installed'],true);assert.equal(pf['معلومة: old internet backup job (fatorty-daily-backup) is still scheduled'],false);
  // المهمة نفسها زي ما pg_cron هيشغّلها (من غير أي طلب من مستخدم)
  assert.equal(+(await pg.query('select public.sns_backup_all_shops() n')).rows[0].n,orgs);
  // الدور اتلغى بعد المهمة: مفيش حاجة بتفضل «دور خدمة» في نفس الجلسة
  assert.equal((await pg.query("select coalesce(auth.role(),'') r")).rows[0].r,'');
  // مستخدم عادي (حتى المالك) مايقدرش يشغّلها
  const asOwner=await asActor(pg,ids.owner,tx=>tx.query('select public.sns_backup_all_shops()')).then(()=>'ok',e=>e.message);
  assert.match(asOwner,/permission denied/);
  console.log(`PASS installing twice: the internet job is replaced by «sns-daily-backup» at 02:00 UTC (04:00 Cairo), every one of the ${orgs} shops backed up right away, the job runs on its own, app users cannot call it`);
  await pg.exec(await file('sns-r119-backup-rollback.sql'));await pg.exec(await file('sns-r119-backup-rollback.sql'));
  assert.deepEqual(await jobs(pg),[{jobname:'fatorty-daily-backup',schedule:'0 2 * * *',command:OLD}]);
  assert.equal(+today,orgs);
  await pg.exec(await file('sns-r119-backup.sql'));
  assert.deepEqual((await jobs(pg)).map(j=>j.jobname),['sns-daily-backup']);
  console.log('PASS rollback (twice) restores the old job exactly (same schedule and command); installing again works');

  // محل واحد بيفشل → التثبيت كله بيتلغي ومفيش أي تغيير
  pg=await setup();
  await pg.exec(`create function public.r119_fail() returns trigger language plpgsql as $$ begin
      if new.org_id='${ids.otherShop||ids.mainShop}' then raise exception 'disk full'; end if; return new; end $$;
    create trigger r119_fail before insert or update on public.sns_org_backups for each row execute function public.r119_fail();`);
  const err=await pg.exec(await file('sns-r119-backup.sql')).then(()=>'ok',e=>e.message);
  assert.match(err,/SNS_BACKUP_INCOMPLETE/);
  try{await pg.exec('rollback');}catch(_){}
  assert.deepEqual((await jobs(pg)).map(j=>j.jobname),['fatorty-daily-backup'],'nothing changed');
  assert.equal(await pg.query("select to_regprocedure('public.sns_backup_all_shops()') f").then(r=>r.rows[0].f),null);
  console.log('PASS if one shop cannot be backed up, the whole install is cancelled: the old job stays and nothing is created');
  process.exit(0);
})().catch(e=>{console.error(e);process.exit(1);});
