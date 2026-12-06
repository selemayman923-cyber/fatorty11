const {expect}=require('@playwright/test');
async function boot(page){
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.route(/^https?:\/\/(?!localhost[:/])/,route=>route.abort());
  await page.addInitScript(()=>localStorage.setItem('fat_mode','online'));
  await page.route('**/vendor/supabase.min.js',route=>route.fulfill({contentType:'application/javascript',body:"window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})}})}"}));
  await page.goto('/index.html');await expect(page.locator('#landing')).toBeVisible();
  await page.evaluate(()=>{
    hideLanding();hideAuthScreen();migrate();
    Object.assign(db.settings,{company:'اختبار r71',role:'manager',termsAccepted:true,_guideShown:true,vat:0,cashierMustShift:false,activeBranch:'main'});
    snsSetActivity('upholstery');SUB={plan:'pro',status:'active'};
    db.branches=[{id:'main',name:'الأساسي'},{id:'home',name:'البيت'}];
    db.products=[{id:'cloth',sku:'TEST-71',name:'قماش اختبار',qty:10,bq:{main:5,home:5},cost:20,price:40,unit:'قطعة'}];
    _rebuildProdIdx();db.sales=[];db.purchases=[];db.stockMoves=[];db.transfers=[];go('sales');
  });return errors;
}

module.exports={boot};
