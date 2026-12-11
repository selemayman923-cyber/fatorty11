const assert=require('node:assert/strict'),fs=require('node:fs/promises');const {createAccountingDatabase}=require('./accounting-postgres-fixture');
(async()=>{const pg=await createAccountingDatabase();try{
 const sql=await fs.readFile('supabase/sns-r76-supplier-finance.sql','utf8');await assert.rejects(pg.exec(sql),/SNS_R76_PREREQUISITES_MISSING/);await pg.exec('rollback');
 for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
 await pg.exec(await fs.readFile('tools/fixtures/stock-reservations.sql.reference','utf8'));await pg.exec(await fs.readFile('supabase/sns-r75-stock-integrity.sql','utf8'));
 const defs=async()=>(await pg.query("select proname,pg_get_functiondef(oid) as definition from pg_proc where pronamespace='public'::regnamespace and proname in ('sns_check_invoice_settlement','sns_apply_changes_checked','sns_apply_changes_checked_base_r28') order by proname")).rows;
 const before=await defs();await pg.exec(sql);await pg.exec(sql);const report=(await pg.query(await fs.readFile('supabase/sns-r76-preflight.sql','utf8'))).rows[0];
 for(const k of ['supported_settlement_contract','checked_sync','r75_stock_ready','r76_settlement_installed','deferred_finance_guard','authenticated_ready'])assert.equal(report[k],true,k);assert.equal(report.anon_ready,false);assert.equal(report.internal_base_exposed,false);
 await pg.exec(await fs.readFile('supabase/sns-r76-rollback.sql','utf8'));assert.deepEqual(await defs(),before);
 console.log('PASS r76 prerequisites fail atomically; repeated install/preflight pass; clean rollback restores settlement definition exactly and preserves public/r28 balance functions');
}finally{await pg.close();}})().catch(e=>{console.error(e);process.exitCode=1});
