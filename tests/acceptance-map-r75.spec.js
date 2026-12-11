const {test,expect}=require('@playwright/test');const {boot}=require('./support/shop');const fs=require('node:fs/promises');
test.use({serviceWorkers:'block'});
for(const role of ['manager','cashier','stockkeeper','accountant','admin'])for(const device of ['desktop','mobile'])test(`${role} ${device} screen and button inventory`,async({page})=>{
 await page.setViewportSize(device==='mobile'?{width:390,height:844}:{width:1440,height:1000});const errors=await boot(page);
 const inventory=await page.evaluate(async({role,device})=>{
  IS_ADMIN=role==='admin';db.settings.role=role==='admin'?'manager':role;window._fatMyBranch=['cashier','stockkeeper'].includes(role)?'main':null;
  const result=[];
  for(const view of Object.keys(views)){
   let access;try{access=snsViewAccess(view);}catch(e){result.push({view,role,device,status:'access-error',error:e.message});continue;}
   if(access!=='open'){result.push({view,role,device,status:'blocked-by-activity-role-or-plan',access});continue;}
   try{closeModal();go(view);await new Promise(r=>setTimeout(r,0));const buttons=[...document.querySelectorAll('#content button,#topActions button')].map(b=>({label:(b.innerText||b.getAttribute('aria-label')||b.title||'').trim().slice(0,100),disabled:b.disabled}));result.push({view,role,device,status:'screen-rendered-action-not-executed',landed:current,buttons,inputs:document.querySelectorAll('#content input,#content select').length});}
   catch(e){result.push({view,role,device,status:'render-error',error:e.message});}
  }return result;
 },{role,device});
 await fs.mkdir('review-evidence/maps',{recursive:true});await fs.writeFile(`review-evidence/maps/${role}-${device}.json`,JSON.stringify({inventory,pageErrors:errors},null,2));
 expect(inventory.filter(r=>r.status==='render-error'||r.status==='access-error')).toEqual([]);expect(errors).toEqual([]);
});
test('real browser measures catalog and invoice tasks on synthetic scale',async({page})=>{
 await boot(page);const timings=await page.evaluate(()=>{
  const nav=performance.getEntriesByType('navigation')[0];const metrics={environment:'Local Chromium, desktop; no WAN/mobile-device claim',domContentLoaded:nav.domContentLoadedEventEnd,products:5000,sales:10000,measurements:{}};
  db.products=Array.from({length:5000},(_,i)=>({id:'p'+i,sku:'S'+i,name:'قماش اختبار '+i,unit:'قطعة',qty:10,bq:{main:5,home:5},cost:20,price:40,cat:'أقمشة'}));_rebuildProdIdx();
  db.sales=Array.from({length:10000},(_,i)=>({id:'s'+i,no:i+1,date:today(),branch:'main',customerName:'عميل اختبار',items:[{pid:'p0',qty:1,price:40,cost:20}],sub:40,total:40,cost:20,profit:20,paidAmount:40,dueAmount:0,payMethod:'cash'}));
  const measure=(name,fn)=>{const values=[];fn();for(let i=0;i<5;i++){const t=performance.now();fn();values.push(performance.now()-t);}values.sort((a,b)=>a-b);metrics.measurements[name]={medianMs:values[2],minMs:values[0],maxMs:values.at(-1)};};
  measure('product-table-render',()=>go('products'));measure('sale-list-render',()=>go('sales'));measure('invoice-search',()=>{snsInvoiceFilters.sales.query='9999';snsRenderInvoiceList('sales');});snsInvoiceFilters.sales.query='';
  measure('trial-balance-10000-sales',()=>fatTrialBalance('',''));measure('sku-lookup-5000',()=>findProduct('p4999'));
  return metrics;
 });await fs.writeFile('review-evidence/performance-browser.json',JSON.stringify(timings,null,2));expect(Object.values(timings.measurements).every(v=>Number.isFinite(v.medianMs))).toBe(true);
});
