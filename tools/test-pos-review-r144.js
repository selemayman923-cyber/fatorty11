#!/usr/bin/env node
// r144: sales screen review for the fabric shop.
// 1) the cashier must not see the stock value at cost in the quick summary;
// 2) the summary cards stay inside their box on a phone and on a desktop;
// 3) the customer's last visit reads 2026-12-25 (not 25-12-2026) on the sales screen and in the customer profile;
// 4) keyboard shortcut hints are hidden on a phone.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{spawn}=require('node:child_process');
const root=path.resolve(__dirname,'..');
(async()=>{
  const port=8600+Math.floor(Math.random()*80);
  const server=spawn('python3',['-m','http.server',String(port),'--bind','127.0.0.1'],{cwd:root,stdio:'ignore'});
  let browser;
  try{
    await new Promise(r=>setTimeout(r,800));
    let chromium;try{({chromium}=require('playwright'));}catch{({chromium}=require('@playwright/test'));}
    const exe=['/opt/pw-browsers/chromium','/opt/pw-browsers/chromium/chrome-linux/chrome'].find(p=>fs.existsSync(p));
    browser=await chromium.launch(exe?{executablePath:exe}:{});
    for(const [w,h] of [[390,844],[1280,800]]){
      const page=await browser.newPage({viewport:{width:w,height:h},timezoneId:'Africa/Cairo'});
      const errors=[];page.on('pageerror',e=>errors.push(e.message));
      await page.route(/^https?:\/\/(?!127\.0\.0\.1)/,r=>r.abort());
      await page.addInitScript(()=>{localStorage.setItem('fat_mode','online');localStorage.setItem('fat_nav_nudged','1');});
      await page.route('**/vendor/supabase.min.js',r=>r.fulfill({contentType:'application/javascript',body:"window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})}})};"}));
      await page.goto(`http://127.0.0.1:${port}/index.html`);await page.waitForFunction(()=>typeof hideLanding==='function');
      const setup=role=>page.evaluate(role=>{hideLanding();hideAuthScreen();migrate();snsSetActivity('upholstery');
        Object.assign(db.settings,{company:'أقمشة النور',role,cashierMustShift:false,termsAccepted:true,_guideShown:true,activeBranch:'main',vat:0,posKpiOpen:true});
        db.branches=[{id:'main',name:'الفرع الرئيسي'}];SUB={plan:'pro',status:'active'};
        db.products=[{id:'fm',name:'فوم أصفر 4 سم | 120×200 سم | كثافة 22 مخصوص للورش',unit:'لوح',qty:12345.5,bq:{main:12345.5},cost:1300.75,price:1500}];
        db.customers=[{id:'w',name:'ورشة الأمل',phone:'01100000000',balance:31615}];
        db.sales=[{id:'s0',no:1,date:'2026-12-25',ts:'2026-12-25T10:00:00.000Z',customerId:'w',customerName:'ورشة الأمل',total:1500,paidAmount:1500,dueAmount:0,payMethod:'cash',branch:'main',items:[{pid:'fm',name:'فوم',qty:1,price:1500,cost:1300}]}];
        _rebuildCustIdx();_rebuildProdIdx();applyBrand();applyLang();go('pos');
        const s=document.getElementById('posCustomer');s.value='w';s.dispatchEvent(new Event('change',{bubbles:true}));},role);
      for(const role of ['cashier','manager']){
        await setup(role);await page.waitForTimeout(300);
        const r=await page.evaluate(()=>{const bar=document.getElementById('posKpiBar'),box=bar.getBoundingClientRect();
          const clipped=[...bar.children].filter(c=>{const b=c.getBoundingClientRect();return b.left<box.left-1||b.right>box.right+1;}).map(c=>c.innerText.split('\n')[0]);
          const card=document.getElementById('posMemberCard')||document.getElementById('content');
          const hint=document.getElementById('posKeysHint');
          const dark=document.body.classList.contains('dark');const vals=[...bar.querySelectorAll('.pos-kpi-val')].filter(v=>v.scrollWidth>v.clientWidth+1||/…|\.\.\./.test(v.innerText)).map(v=>v.innerText);
          return {kpi:bar.innerText,clipped,cutValues:vals,card:card.innerText,hintShown:!!hint&&getComputedStyle(hint).display!=='none'&&hint.getBoundingClientRect().height>0};});
        if(role==='cashier')assert.ok(!/إجمالي المخزون/.test(r.kpi),`${w}: the cashier sees the stock value at cost`);
        else assert.ok(/إجمالي المخزون/.test(r.kpi),`${w}: the owner should still see the stock value`);
        assert.deepEqual(r.clipped,[],`${w} ${role}: summary cards cut off`);
        assert.deepEqual(r.cutValues.filter(v=>/[0-9]/.test(v)),[],`${w} ${role}: a money figure in the summary is cut`);
        assert.ok(!/25-12-2026/.test(r.card),`${w}: last visit reads backwards on the sales screen`);
        if(w===390)assert.equal(r.hintShown,false,'keyboard hints shown on a phone');
      }
      await page.evaluate(()=>fatCustProfile('w'));await page.waitForTimeout(200);
      const prof=await page.evaluate(()=>document.getElementById('modal')?.innerText||'');
      assert.ok(/2026-12-25/.test(prof)||/25\/12|٢٥/.test(prof),'profile has no last visit');
      assert.ok(!/25-12-2026/.test(prof),`${w}: last visit reads backwards in the customer profile`);
      assert.deepEqual(errors,[]);
      const darkCard=await page.evaluate(()=>{document.body.classList.add('dark');const c=document.querySelector('#posKpiBar .pos-kpi-card');const bg=getComputedStyle(c).backgroundColor;document.body.classList.remove('dark');return bg;});
      assert.notEqual(darkCard,'rgb(255, 255, 255)',`${w}: summary cards stay white in dark mode`);
      const lines=await page.evaluate(()=>[...document.querySelectorAll('#posKpiBar .pos-kpi-val')].map(v=>Math.round(v.getBoundingClientRect().height/parseFloat(getComputedStyle(v).lineHeight||'20'))));
      assert.ok(lines.every(n=>n<=1),`${w}: a summary figure wraps over two lines`);
      fs.mkdirSync(path.join(root,'review-evidence'),{recursive:true});
      await page.evaluate(()=>{closeModal();go('pos');});await page.waitForTimeout(250);
      for(const theme of ['light','dark']){await page.evaluate(t=>document.body.classList.toggle('dark',t==='dark'),theme);await page.waitForTimeout(100);
        await page.screenshot({path:path.join(root,`review-evidence/r144-pos-${w}-${theme}.png`)});}
      await page.close();
    }
  }finally{await browser?.close();server.kill();}
  console.log('PASS r144 sales screen: cashier sees no stock cost, summary cards fit, last visit reads correctly, no key hints on phones');
})().catch(e=>{console.error(e);process.exitCode=1;});
