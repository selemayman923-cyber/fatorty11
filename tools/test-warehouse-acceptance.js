const assert=require('node:assert/strict'),fs=require('node:fs/promises'),{randomUUID}=require('node:crypto');
const {ids,createAccountingDatabase,applyBatch,asActor}=require('./accounting-postgres-fixture');
const request=upserts=>({p_batch:randomUUID(),p_upserts:upserts,p_deletes:[],p_settings:null,p_settings_base:null});
(async()=>{
 const pg=await createAccountingDatabase();
 try{
  for(const file of ['sns-warehouse-requests.sql','sns-r62-operations.sql'])await pg.exec(await fs.readFile('supabase/'+file,'utf8'));
  await applyBatch(pg,ids.owner,ids.mainShop,request([
   {kind:'branches',local_id:'main',base:null,data:{id:'main',name:'الأساسي'}},
   {kind:'branches',local_id:'home',base:null,data:{id:'home',name:'البيت'}},
   {kind:'products',local_id:'p',base:null,data:{id:'p',name:'قطعة',unit:'قطعة',qty:10,cost:20,bq:{main:5,home:5}}}
  ]));
  const id=randomUUID(),shipId=randomUUID();
  const action=(actor,mode)=>asActor(pg,actor,tx=>tx.query('select public.sns_warehouse_request($1,$2,$3,$4,$5,$6,$7,$8) as data',[ids.mainShop,id,mode,'main','home','p',2,null]));
  await action(ids.owner,'create');await action(ids.owner,'approve');await action(ids.owner,'prepare');
  const transit=(actor,mode,operation,quantity)=>asActor(pg,actor,tx=>tx.query('select public.sns_warehouse_transit($1,$2,$3,$4,$5) as data',[ids.mainShop,id,mode,operation,quantity??null]));
  const stock=async()=>((await pg.query("select data from public.v2_records where org_id=$1 and kind='products' and local_id='p'",[ids.mainShop])).rows[0].data);
  await transit(ids.owner,'ship',shipId);await transit(ids.owner,'ship',shipId);
  let data=await stock();assert.equal(data.bq.main,3);assert.equal(data.bq.home,5);assert.equal(data.bq['__sns_transit_'+id],2);assert.equal(data.qty*data.cost,200);
  await assert.rejects(action(ids.owner,'cancel'),/SNS_TRANSIT_STATE/);
  await assert.rejects(transit(ids.cashier,'receive',randomUUID(),1),/SNS_REQUEST_FORBIDDEN/);
  await assert.rejects(transit(ids.otherOwner,'receive',randomUUID(),1),/SNS_REQUEST_FORBIDDEN/);
  const first=randomUUID();await Promise.all([transit(ids.owner,'receive',first,1),transit(ids.owner,'receive',first,1)]);
  await transit(ids.owner,'receive',randomUUID(),1);
  data=await stock();assert.equal(data.bq.main,3);assert.equal(data.bq.home,7);assert.equal(data.qty,10);assert.equal(Object.keys(data.bq).some(k=>k.startsWith('__sns_transit_')),false);
  await assert.rejects(transit(ids.owner,'receive',randomUUID(),1),/SNS_TRANSIT_STATE/);
  assert.equal((await pg.query('select count(*)::int as count from public.sns_shipment_operations where org_id=$1',[ids.mainShop])).rows[0].count,3);
  assert.equal((await pg.query("select count(*)::int as count from public.v2_records where org_id=$1 and kind='transfers'",[ids.mainShop])).rows[0].count,3);
  const changes=await pg.query("select sum((data->>'delta')::numeric) as net,count(*)::int as count from public.v2_records where org_id=$1 and kind='stockMoves'",[ids.mainShop]);assert.equal(Number(changes.rows[0].net),0);assert.equal(changes.rows[0].count,6);
  await require('./assert-database-restore')(pg,['v2_records','sns_warehouse_requests','sns_warehouse_shipments','sns_shipment_operations']);
  console.log('PASS transit 5+5 -> 3+5+2 in transit -> 3+7; value 200; duplicate ship/receive accepted once; excess receive, in-flight cancellation and forbidden roles rejected; 3 transfers and 6 balanced movements');
 }finally{await pg.close();}
})().catch(error=>{console.error(error.stack||error);if(error.where)console.error(error.where);process.exitCode=1});
