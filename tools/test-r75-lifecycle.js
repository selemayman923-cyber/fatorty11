const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const {createAccountingDatabase}=require('./accounting-postgres-fixture');
(async()=>{const pg=await createAccountingDatabase();try{
 const sql=await fs.readFile('supabase/sns-r75-stock-integrity.sql','utf8');
 await assert.rejects(pg.exec(sql),/SNS_R75_PREREQUISITES_MISSING/);await pg.exec('rollback');
 for(const file of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+file,'utf8'));
 await pg.exec(await fs.readFile('tools/fixtures/stock-reservations.sql.reference','utf8'));
 const definitions=async()=>JSON.stringify((await pg.query("select oid::regprocedure::text as name,pg_get_functiondef(oid) as body from pg_proc where pronamespace='public'::regnamespace and proname in ('sns_apply_changes_checked','sns_apply_changes_checked_base_r28') order by proname")).rows);
 const before=await definitions();await pg.exec(sql);assert.equal(await definitions(),before);
 await pg.exec(await fs.readFile('supabase/sns-r75-rollback.sql','utf8'));assert.equal(await definitions(),before);
 assert.equal((await pg.query("select to_regprocedure('public.sns_stock_events_ready()') is null as removed")).rows[0].removed,true);
 console.log('PASS missing prerequisites abort atomically; clean rollback removes r75 only; r28 public balance wrapper and internal base definitions unchanged');
}finally{await pg.close();}})().catch(e=>{console.error(e);process.exitCode=1});
