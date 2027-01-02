const assert=require('node:assert/strict');const fs=require('node:fs/promises');const path=require('node:path');const {randomUUID,createHash}=require('node:crypto');const {execFileSync}=require('node:child_process');
const {ids,createAccountingDatabase,asActor,applyBatch}=require('./accounting-postgres-fixture');
(async()=>{
  const pg=await createAccountingDatabase();
  try{
    for(let n=0;n<2;n++)for(const sql of ['org-party-balances.sql','sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql'])await pg.exec(await fs.readFile(path.join(__dirname,'../supabase',sql),'utf8'));
    const record={id:'test-purchase',supplierId:'supplier',invoiceRef:'SUP-71',branch:'main',date:'2026-12-05',total:100,payMethod:'credit',paidAmount:0,dueAmount:100,items:[]};
    const request=value=>({p_batch:randomUUID(),p_upserts:[{kind:'purchases',local_id:'test-purchase',data:value,base:null}],p_deletes:[],p_settings:null,p_settings_base:null});
    await assert.rejects(applyBatch(pg,ids.stockkeeper,ids.mainShop,request(record)),/SNS_PURCHASE_OWNER_REQUIRED/);
    await assert.rejects(applyBatch(pg,ids.accountant,ids.mainShop,request(record)),/SNS_PURCHASE_OWNER_REQUIRED/);
    await applyBatch(pg,ids.owner,ids.mainShop,request(record));
    assert.equal((await asActor(pg,ids.otherOwner,tx=>tx.query('select count(*)::int as count from public.v2_records where org_id=$1',[ids.mainShop]))).rows[0].count,0);
    const perms=(await pg.query("select has_table_privilege('authenticated','public.v2_records','UPDATE') as writes,has_function_privilege('anon','public.sns_can_manage_party_balances(uuid)','EXECUTE') as anon")).rows[0];assert.equal(perms.writes,false);assert.equal(perms.anon,false);
    console.log('PASS SQL installs twice; owner purchase allowed; stockkeeper/accountant free purchase denied; other shop reads zero rows; direct update and anonymous balance permission denied');
  }finally{await pg.close();}
  execFileSync(process.execPath,[path.join(__dirname,'prepare-release.js')],{stdio:'inherit'});
  const out=path.join(__dirname,'../dist-release');
  for(const line of (await fs.readFile(path.join(out,'SHA256SUMS.txt'),'utf8')).trim().split('\n')){const [hash,name]=line.split('  ');assert.equal(createHash('sha256').update(await fs.readFile(path.join(out,name))).digest('hex'),hash,name);}
  const config=JSON.parse(await fs.readFile(path.join(out,'vercel.json'),'utf8'));assert.ok(config.routes.some(row=>row.headers?.['X-Content-Type-Options']==='nosniff'));
  const html=await fs.readFile(path.join(out,'index.html'),'utf8');assert.match(html,/2026\.12\.25-r183/);assert.doesNotMatch(html,/BEGIN (?:RSA |EC )?PRIVATE KEY|sb_secret_[A-Za-z0-9]{20,}/);
  console.log('PASS authoritative runtime copies, all SHA256 hashes, r183 identifier, headers and private-key pattern scan');
})().catch(error=>{console.error(error);process.exitCode=1});
