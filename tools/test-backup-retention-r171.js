// r171: تنظيف النسخ الاحتياطية على PGlite: preflight، تثبيت مرتين، تجربة من غير حذف، الحذف بيسيب آخر 30 يوم + أول نسخة من كل شهر،
// مرة تانية مابيشيلش حاجة، البيانات الحية مابتتلمسش، المستخدم العادي مايقدرش يشغّلها، والرجوع بيشيل المهمة والدالة بس.
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const {ids,createAccountingDatabase,asActor}=require('./accounting-postgres-fixture');
(async()=>{const pg=await createAccountingDatabase();
  await pg.exec(await fs.readFile('supabase/org-backups.sql','utf8'));
  await pg.exec(`create extension if not exists pg_cron_stub;`).catch(()=>{});
  await pg.exec(`create schema if not exists cron;
    create table if not exists cron.job(jobid bigserial primary key, jobname text unique, schedule text, command text, active boolean default true);
    create or replace function cron.schedule(p_name text, p_schedule text, p_command text) returns bigint language sql as $$
      insert into cron.job(jobname,schedule,command) values (p_name,p_schedule,p_command)
      on conflict (jobname) do update set schedule=excluded.schedule, command=excluded.command returning jobid $$;
    create or replace function cron.unschedule(p_id bigint) returns boolean language sql as $$ delete from cron.job where jobid=p_id returning true $$;
    insert into cron.job(jobname,schedule,command) values ('sns-daily-backup','0 2 * * *','select public.sns_backup_all_shops()') on conflict do nothing;`);
  const org=(await pg.query('select id from public.orgs limit 1')).rows[0].id;
  // 100 يوم نسخ لمحل واحد
  await pg.query(`insert into public.sns_org_backups(org_id,day,data) select $1, d::date, jsonb_build_object('day',d::date)
    from generate_series(current_date-99, current_date, interval '1 day') d`,[org]);
  const live=async()=>(await pg.query('select count(*)::int n, md5(string_agg(data::text,\'\' order by kind,local_id)) h from public.v2_records')).rows[0];
  const live0=await live();
  const pf=Object.fromEntries((await pg.query((await fs.readFile('supabase/sns-r171-backup-retention-preflight.sql','utf8')).replace(/exists\(select 1 from pg_extension where extname='pg_cron'\)/,'true'))).rows.map(r=>[r.check_name,r]));
  for(const [k,v] of Object.entries(pf))if(!k.startsWith('معلومة'))assert.equal(v.ok,true,'preflight '+k);
  const expected=(await pg.query(`select count(*)::int n from public.sns_org_backups b where b.day<current_date-30
    and b.day<>(select min(x.day) from public.sns_org_backups x where x.org_id=b.org_id and date_trunc('month',x.day)=date_trunc('month',b.day))`)).rows[0].n;
  assert.equal(+pf['معلومة: backups that would be removed'].detail,expected);assert.ok(expected>50);
  const install=await fs.readFile('supabase/sns-r171-backup-retention.sql','utf8');
  await pg.exec(install);await pg.exec(install);   // تثبيت مرتين عادي
  assert.equal((await pg.query("select count(*)::int n from cron.job where jobname='sns-prune-backups'")).rows[0].n,1);
  assert.equal((await pg.query('select public.sns_prune_org_backups(30,true) n')).rows[0].n,expected,'dry run counts');
  assert.equal((await pg.query('select count(*)::int n from public.sns_org_backups')).rows[0].n,100,'dry run deletes nothing');
  await assert.rejects(pg.query('select public.sns_prune_org_backups(3)'),/SNS_PRUNE_KEEP_TOO_SHORT/);
  assert.equal((await pg.query('select public.sns_prune_org_backups() n')).rows[0].n,expected);
  const left=(await pg.query(`select day::text d from public.sns_org_backups order by day`)).rows.map(r=>r.d);
  const recent=left.filter(d=>d>=(new Date(Date.now()-30*864e5)).toISOString().slice(0,10));
  assert.ok(recent.length>=30,'last 30 days kept');
  const months=new Set(left.map(d=>d.slice(0,7)));for(const m of months)assert.ok(left.some(d=>d.startsWith(m)),'one per month');
  assert.equal(left.length,100-expected);
  assert.equal((await pg.query('select public.sns_prune_org_backups() n')).rows[0].n,0,'second run removes nothing');
  assert.deepEqual(await live(),live0,'live shop data untouched');
  // المستخدم العادي مايقدرش يشغّلها
  await assert.rejects(asActor(pg,ids.owner,c=>c.query('select public.sns_prune_org_backups()')),/permission denied/);
  // الرجوع
  await pg.exec(await fs.readFile('supabase/sns-r171-backup-retention-rollback.sql','utf8'));
  assert.equal((await pg.query("select count(*)::int n from cron.job where jobname='sns-prune-backups'")).rows[0].n,0);
  assert.equal((await pg.query("select count(*)::int n from cron.job where jobname='sns-daily-backup'")).rows[0].n,1,'daily backup job untouched');
  assert.equal((await pg.query("select to_regprocedure('public.sns_prune_org_backups(integer,boolean)') is null x")).rows[0].x,true);
  console.log('backup retention r171 OK ('+expected+' of 100 old backups pruned)');process.exit(0);
})().catch(e=>{console.error(e);process.exit(1);});
