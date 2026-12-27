#!/usr/bin/env node
// r145: sales screen polish.
// 1) opening the quick summary is a choice of this device only (it used to open on the cashier's device too);
// 2) no «EN» button while the program is in Arabic (an English user still gets «ع» to come back);
// 4) reports say «مقابل» not «vs», and «اتولّد» times are Arabic, Cairo time, not 12/27/2026, 6:18:13 AM;
// 3) on a phone the quick items and the categories are each one row that scrolls sideways, so the items list is reached sooner.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{spawn}=require('node:child_process');
const root=path.resolve(__dirname,'..');
(async()=>{
  const port=8520+Math.floor(Math.random()*70);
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
      const r=await page.evaluate(()=>{hideLanding();hideAuthScreen();migrate();snsSetActivity('upholstery');
        Object.assign(db.settings,{company:'أقمشة النور',role:'manager',cashierMustShift:false,termsAccepted:true,_guideShown:true,activeBranch:'main',lang:'ar'});
        db.branches=[{id:'main',name:'الفرع الرئيسي'}];SUB={plan:'pro',status:'active'};
        const cats=['أقمشة','إسفنج','إكسسوارات','فير','مخدات','سوست','ستاير','مراتب'];
        db.products=Array.from({length:24},(_,i)=>({id:'p'+i,name:'صنف رقم '+(i+1)+' بإسم طويل شوية',cat:cats[i%cats.length],unit:'قطعة',qty:10,bq:{main:10},cost:5,price:10,pinned:i<12}));
        db.settings.posFavorites=db.products.slice(0,12).map(p=>p.id);
        _rebuildProdIdx();applyBrand();applyLang();go('pos');
        const before=!!db.settings.posKpiOpen;togglePosKpi();
        const open=getComputedStyle(document.getElementById('posKpiBar')).display!=='none';
        const lang=document.getElementById('langBtn');
        const row=id=>{const e=document.getElementById(id);if(!e||!e.children.length)return null;const kids=[...e.querySelectorAll('button')].filter(x=>x.getBoundingClientRect().height>0);const tall=Math.max(...kids.map(x=>x.getBoundingClientRect().height));const tops=kids.map(x=>x.getBoundingClientRect().top);return {rows:(Math.max(...tops)-Math.min(...tops))>tall*0.6?2:1,scroll:e.scrollWidth>e.clientWidth||getComputedStyle(e).overflowX!=='visible'};};
        return {before,open,synced:!!db.settings.posKpiOpen,langShown:!!lang&&getComputedStyle(lang).display!=='none',hot:row('posHotBar'),cats:row('posCatBar')};});
      assert.equal(r.open,true,'summary did not open');
      assert.equal(r.synced,false,`${w}: opening the summary is saved in the shared settings, so it opens on every device`);
      assert.equal(r.langShown,false,`${w}: «EN» button shown in the Arabic program`);
      if(w===390){
        for(const k of ['hot','cats'])if(r[k])assert.ok(r[k].rows<=1&&r[k].scroll,`390: ${k} should be one sideways row, got ${JSON.stringify(r[k])}`);
      }
      // remembered on this device after a reload of the screen
      const again=await page.evaluate(()=>{go('dashboard');go('pos');return getComputedStyle(document.getElementById('posKpiBar')).display!=='none';});
      assert.equal(again,true,`${w}: this device forgot that the summary was open`);
      // an English user can still come back
      const en=await page.evaluate(()=>{db.settings.lang='en';applyLang();const b=document.getElementById('langBtn');const v={shown:getComputedStyle(b).display!=='none',text:b.textContent};db.settings.lang='ar';applyLang();return v;});
      assert.deepEqual(en,{shown:true,text:'ع'},'an English user must see «ع» to go back to Arabic');
      const words=await page.evaluate(()=>{const out={};for(const v of ['targets','forecast','zreport']){try{go(v);}catch(e){out[v]='error '+e.message;continue;}out[v]=document.getElementById('content').innerText;}go('pos');return out;});
      for(const v of ['targets','forecast'])assert.ok(!/\bvs\b/.test(words[v]),`${w}: «vs» on ${v}`);
      assert.ok(/اتولّد/.test(words.zreport),'Z report has no generated time');
      assert.ok(!/\b(AM|PM)\b|\d{1,2}\/\d{1,2}\/\d{4}/.test(words.zreport),`${w}: Z report time is in English: `+(words.zreport.match(/اتولّد.{0,40}/)||[''])[0]);
      assert.deepEqual(errors,[]);
      fs.mkdirSync(path.join(root,'review-evidence'),{recursive:true});
      await page.screenshot({path:path.join(root,`review-evidence/r145-pos-${w}.png`)});
      await page.close();
    }
  }finally{await browser?.close();server.kill();}
  console.log('PASS r145 sales screen: summary is per device, no EN button in Arabic, one sideways row of quick items and categories on phones');
})().catch(e=>{console.error(e);process.exitCode=1;});
