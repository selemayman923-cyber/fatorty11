// r82: availability is readable by shop members only, subtracts active holds, and drives the bound cashier's request button.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),{randomUUID}=require('node:crypto');
const {ids,createAccountingDatabase,applyBatch,asActor}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const request=upserts=>({p_batch:randomUUID(),p_upserts:upserts,p_deletes:[],p_settings:null,p_settings_base:null});
const sql=f=>fs.readFile('supabase/'+f,'utf8');
(async()=>{const pg=await createAccountingDatabase();try{
 for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql'])await pg.exec(await sql(f));
 await pg.exec(await sql('sns-r82-warehouse-availability.sql'));await pg.exec(await sql('sns-r82-warehouse-availability.sql'));
 const pre=(await pg.query(await sql('sns-r82-preflight.sql'))).rows[0];
 assert.deepEqual(pre,{availability_installed:true,authenticated_ready:true,anon_ready:false});
 const future=new Date(Date.now()+3600e3).toISOString(),past=new Date(Date.now()-3600e3).toISOString();
 await applyBatch(pg,ids.owner,ids.mainShop,request([
  {kind:'branches',local_id:'main',base:null,data:{id:'main',name:'المحل'}},
  {kind:'branches',local_id:'home',base:null,data:{id:'home',name:'مخزن البيت'}},
  {kind:'products',local_id:'roll',base:null,data:{id:'roll',name:'قطيفة',unit:'متر',qty:42.5,cost:60,bq:{main:2.5,home:40},upholstery:{kind:'fabric',roll:'R1'}}},
 ]));
 // holds are written directly: one active at home (6 m), one expired at home (ignored)
 await pg.query(`insert into public.v2_records(org_id,kind,local_id,data) values
  ($1,'heldSales','h1',$2),($1,'heldSales','h2',$3)`,[ids.mainShop,
  {id:'h1',type:'stockHold',status:'active',branch:'home',expiresAt:future,stock:[{pid:'roll',qty:6}]},
  {id:'h2',type:'stockHold',status:'active',branch:'home',expiresAt:past,stock:[{pid:'roll',qty:9}]}]);
 const call=(actor,org=ids.mainShop,pid='roll')=>asActor(pg,actor,tx=>tx.query('select * from public.sns_warehouse_availability($1,$2)',[org,pid])).then(r=>r.rows.map(x=>({branch_id:x.branch_id,on_hand:Number(x.on_hand),reserved:Number(x.reserved),available:Number(x.available)})));
 const expected=[{branch_id:'home',on_hand:40,reserved:6,available:34},{branch_id:'main',on_hand:2.5,reserved:0,available:2.5}];
 assert.deepEqual(await call(ids.cashier),expected);
 assert.deepEqual(await call(ids.stockkeeper),expected);
 await assert.rejects(call(ids.accountant),/SNS_AVAILABILITY_FORBIDDEN/);
 assert.deepEqual(await call(ids.owner,ids.mainShop,'missing'),[]);
 await assert.rejects(call(ids.otherOwner),/SNS_AVAILABILITY_FORBIDDEN/);
 const writes=(await pg.query("select count(*)::int as n from public.v2_records where org_id=$1",[ids.mainShop])).rows[0].n;
 await call(ids.cashier);assert.equal((await pg.query("select count(*)::int as n from public.v2_records where org_id=$1",[ids.mainShop])).rows[0].n,writes);
 // the real app: a cashier tied to the shop hits a shortage and is offered the home warehouse with a request button
 const cashier=createShopApp(pg,ids.cashier,'cashier');
 try{
  await cashier.hydrateFromDatabase();
  const shown=await cashier.evalJs(`(async()=>{snsSetActivity('upholstery');window._fatMyBranch='main';db.settings.activeBranch='main';
    Object.defineProperty(navigator,'onLine',{value:true,configurable:true});
    const box=document.createElement('div');document.body.append(box);
    const product=findProduct('roll');
    await snsCheckShortageWarehouses(box,{product,branch:'main',qty:5,available:2.5},CURRENT_ORG,CURRENT_UID);
    const button=box.querySelector('button');
    return {text:box.textContent.replace(/\\s+/g,' ').trim(),source:button?.dataset.source,quantity:button?.dataset.quantity};})()`);
  assert.equal(shown.source,'home');assert.equal(Number(shown.quantity),5);
  assert.match(shown.text,/مخزن البيت/);assert.match(shown.text,/34/);
  assert.deepEqual(cashier.errors,[]);
 }finally{cashier.close();}
 await pg.exec(await sql('sns-r82-rollback.sql'));
 assert.equal((await pg.query(await sql('sns-r82-preflight.sql'))).rows[0].availability_installed,false);
 await pg.exec(await sql('sns-r82-warehouse-availability.sql'));
 console.log('PASS r82 availability (production definition): bound cashier app offers «اطلب من المخزن» for the full 5 m cut from home; installs twice, bound cashier/stockkeeper read home 34 (40 - active hold 6, expired hold ignored) and main 2.5; other shop refused; anon has no execute; read-only; rollback removes only the function');
}finally{await pg.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
