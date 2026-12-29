// r168: إيميل الدخول مايتطبعش للعميل كاسم الكاشير (التقوى: 151 فاتورة عليها الإيميل)، والفواتير الجديدة تتسجل باسم الدور.
const assert=require('node:assert/strict');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
(async()=>{const pg=await createAccountingDatabase();const day=(await pg.query('select current_date::text d')).rows[0].d;
  const A=createShopApp(pg,ids.owner,'manager');A.day(day);A.online(false);
  const out=A.call(()=>{snsSetActivity('upholstery');Object.assign(db.settings,{company:'التقوى',cloudEmail:'owner.mail@example.com',currentUser:''});
    db.products=[{id:'p',name:'سوفت',unit:'متر',qty:10,bq:{main:10},cost:60,price:90}];_rebuildProdIdx();
    db.sales=[{id:'s1',no:1,date:today(),total:90,paidAmount:90,dueAmount:0,payMethod:'cash',cashier:'owner.mail@example.com',operatorCode:'EMP-83e607aa',orderType:'dinein',items:[{pid:'p',name:'سوفت',qty:1,price:90,cost:60}]}];
    let html='';window.open=()=>({closed:false,document:{write:h=>{html+=h},close(){},getElementById:()=>null},focus(){},print(){},close(){}});printThermal('sale','s1');
    viewInvoice('sale','s1');const a4=document.getElementById('modal').innerHTML;
    const op=snsSaleOperator();return {thermal:html,a4,op:op.cashier};});
  assert.doesNotMatch(out.thermal,/@example\.com/,'thermal receipt hides the email');
  assert.doesNotMatch(out.a4,/@example\.com/,'A4 invoice hides the email');assert.match(out.a4,/التقوى/);
  assert.doesNotMatch(out.op,/@/,'new sales do not store an email as cashier');assert.ok(out.op.length>0);
  assert.equal(A.call(()=>snsCashierShown('أحمد')),'أحمد','a real name still prints');assert.equal(A.call(()=>snsCashierShown(' x@y.co ')),'');
  console.log('cashier name r168 OK');process.exit(0);
})().catch(e=>{console.error(e);process.exit(1);});
