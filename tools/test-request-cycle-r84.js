// r84: دورة طلب قماش بين جهازين على نفس الخادم:
// كاشير المحل يطلب ← المالك يعتمد ← أمين مخزن البيت يجهّز ← المالك يشحن ويستلم ← الكاشير يبيع من الرصيد الجديد.
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
const plain=v=>JSON.parse(JSON.stringify(v));
(async()=>{const pg=await createAccountingDatabase();const apps=[];try{
 for(const f of ['sns-warehouse-requests.sql','sns-r62-operations.sql','sns-r66-invoice-permissions.sql','org-party-balances.sql','sns-r72-staff-finance-compat.sql'])await pg.exec(await fs.readFile('supabase/'+f,'utf8'));
 await pg.exec(await fs.readFile('tools/fixtures/stock-reservations.sql.reference','utf8'));
 await pg.exec(await fs.readFile('supabase/sns-r75-stock-integrity.sql','utf8'));
 await pg.exec(await fs.readFile('supabase/sns-r82-warehouse-availability.sql','utf8'));
 await pg.query("update public.org_members set branch_id='home' where user_id=$1",[ids.stockkeeper]);
 const open=async(actor,role,branch)=>{const app=createShopApp(pg,actor,role);apps.push(app);app.day('2026-12-16');app.online(true);
  if(actor!==ids.owner){await app.hydrateFromDatabase();app.call(b=>{snsSetActivity('upholstery');if(b)window._fatMyBranch=b;db.settings.activeBranch=b||'main';},branch);}
  return app;};
 const owner=await open(ids.owner,'manager');
 owner.call(()=>{snsSetActivity('upholstery');db.branches=[{id:'main',name:'المحل'},{id:'home',name:'مخزن البيت'}];
  db.products=[{id:'roll',name:'قطيفة كحلي',cat:'أقمشة',unit:'متر',qty:42.5,bq:{main:2.5,home:40},cost:80,price:140,upholstery:{kind:'fabric',roll:'R1'}}];_rebuildProdIdx();});
 await owner.sync();
 const server=async()=>plain((await pg.query("select data from public.v2_records where org_id=$1 and kind='products' and local_id='roll'",[ids.mainShop])).rows[0].data);
 const cashier=await open(ids.cashier,'cashier','main');
 // 1) الكاشير شايف إن مخزن البيت فيه 40 ويطلب 5 متر
 const availability=plain(await cashier.call(async()=>{const r=await sb.rpc('sns_warehouse_availability',{p_org:CURRENT_ORG,p_product:'roll'});return r.data.map(x=>[x.branch_id,x.available]);}));
 assert.deepEqual(availability.sort(),[['home',40],['main',2.5]]);
 await cashier.call(async()=>{snsWarehouseRequestOpen({dataset:{product:'roll',source:'home',quantity:'5'}});await snsWarehouseRequestSend(document.querySelector('form[data-request]'));});
 const advance=async(app,action)=>{await app.call(async()=>{await snsWarehouseRequests();});
  const ok=await app.call(async a=>{const b=document.querySelector(`#snsWarehouseList button[data-action="${a}"]`);if(!b)return document.getElementById('snsWarehouseList').innerText;await snsWarehouseRequestAdvance(b);return true;},action);
  assert.equal(ok,true,app===owner?'owner '+action+': '+ok:'stockkeeper '+action+': '+ok);};
 // 2) المالك يعتمد، 3) أمين مخزن البيت يجهّز، 4) المالك يأكد خروج الشحنة ثم الاستلام
 await advance(owner,'approve');
 const keeper=await open(ids.stockkeeper,'stockkeeper','home');
 await advance(keeper,'prepare');
 await advance(owner,'ship');
 let stored=await server();
 assert.equal(stored.bq.home,35);assert.equal(stored.bq.main,2.5);
 await advance(owner,'receive-part');
 stored=await server();
 assert.deepEqual([stored.qty,stored.bq.main,stored.bq.home,Object.keys(stored.bq).some(k=>k.startsWith('__sns_transit_'))],[42.5,7.5,35,false]);
 // 5) الكاشير يحدّث ويبيع 6 متر من المحل والخادم يقبل
 await cashier.hydrateFromDatabase();
 cashier.call(()=>{window._fatMyBranch='main';db.settings.activeBranch='main';go('pos');posTap('roll');
  document.getElementById('up_pick_mode').value='fabric_cm';document.getElementById('up_pick_mode').dispatchEvent(new Event('change',{bubbles:true}));
  const a=document.getElementById('up_pick_amount');a.value='600';a.dispatchEvent(new Event('input',{bubbles:true}));document.getElementById('up_pick_add').click();posCheckout();});
 await cashier.sync();
 stored=await server();
 assert.deepEqual([stored.qty,stored.bq.main,stored.bq.home],[36.5,1.5,35]);
 const requests=(await pg.query('select status from public.sns_warehouse_requests where org_id=$1',[ids.mainShop])).rows.map(r=>r.status);
 assert.deepEqual(requests,['received']);
 for(const app of apps)assert.deepEqual(app.errors,[]);
 console.log('PASS cashier requested 5 m from the home warehouse, owner approved, home stockkeeper prepared, owner shipped and received (home 40→35, shop 2.5→7.5), cashier then sold 6 m and the server accepted it');
}finally{for(const app of apps)app.close();await pg.close();}})().catch(e=>{console.error(e);if(e.where)console.error(e.where);process.exitCode=1;});
