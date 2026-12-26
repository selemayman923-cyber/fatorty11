#!/usr/bin/env node
// r142: the device activation screen showed stray «'+'» text twice (two string joins were escaped by mistake) and a «v4.3» label.
// Opens the screen in a real browser and reads what the owner sees.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{spawn}=require('node:child_process');
const root=path.resolve(__dirname,'..');
(async()=>{
  const port=8700+Math.floor(Math.random()*80);
  const server=spawn('python3',['-m','http.server',String(port),'--bind','127.0.0.1'],{cwd:root,stdio:'ignore'});
  let browser;
  try{
    await new Promise(r=>setTimeout(r,800));
    let chromium;try{({chromium}=require('playwright'));}catch{({chromium}=require('@playwright/test'));}
    const exe=['/opt/pw-browsers/chromium','/opt/pw-browsers/chromium/chrome-linux/chrome'].find(p=>fs.existsSync(p));
    browser=await chromium.launch(exe?{executablePath:exe}:{});
    const page=await browser.newPage({viewport:{width:390,height:844}});
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.route(/^https?:\/\/(?!127\.0\.0\.1)/,r=>r.abort());
    await page.addInitScript(()=>localStorage.setItem('fat_mode','offline'));
    await page.goto(`http://127.0.0.1:${port}/index.html`);
    await page.waitForFunction(()=>typeof fatShowActivationScreen==='function');
    await page.evaluate(()=>fatShowActivationScreen());
    const text=await page.locator('#fatActivation').innerText();
    const device=await page.evaluate(()=>fatDeviceId());
    assert.ok(!text.includes("'"),'stray quote/plus text on the activation screen: '+JSON.stringify(text.match(/.{0,20}'.{0,20}/)?.[0]));
    assert.ok(!/v\d+\.\d+/.test(text),'internal version label on the activation screen');
    for(const want of ['تفعيل SNS','رقم جهازك','ابعت الرقم على الواتساب','تفعيل البرنامج','مشكلة في التفعيل؟','مش عايز نظام أوفلاين؟','اشتغل أونلاين بدل كده'])assert.ok(text.includes(want),'missing: '+want);
    const latin=(text.replace(device,'').replace(/SNS1?/g,'').match(/[A-Za-z]{2,}/g)||[]);
    assert.deepEqual(latin,[],'English words on the activation screen');
    for(const b of await page.locator('#fatActivation button').all()){const box=await b.boundingBox();if(box)assert.ok(box.height>=43.5,'button too small');}
    assert.deepEqual(errors,[]);
    fs.mkdirSync(path.join(root,'review-evidence'),{recursive:true});
    await page.screenshot({path:path.join(root,'review-evidence/r142-activation-390.png')});
    await page.setViewportSize({width:1280,height:900});await page.screenshot({path:path.join(root,'review-evidence/r142-activation-1280.png')});
  }finally{await browser?.close();server.kill();}
  console.log('PASS r142 activation screen: no stray text or version label, Arabic only, every part present');
})().catch(e=>{console.error(e);process.exitCode=1;});
