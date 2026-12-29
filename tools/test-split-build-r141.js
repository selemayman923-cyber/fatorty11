#!/usr/bin/env node
/* r141: the hosting build moves the program into /app.<hash>.js.
   Checks: the build exists and is wired into vercel.json; the page is byte-for-byte the source once the program is put back;
   the offline worker lists the file and serves it from its cache; the built page opens, works offline, and logs no errors. */
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const {execFileSync,spawn}=require('node:child_process');
const root=path.resolve(__dirname,'..');
(async()=>{
  const builder=path.join(root,'tools/build-vercel.js');
  assert.ok(fs.existsSync(builder),'tools/build-vercel.js is missing');
  const cfg=JSON.parse(fs.readFileSync(path.join(root,'vercel.json'),'utf8'));
  assert.equal(cfg.buildCommand,'node tools/build-vercel.js vercel-out');
  assert.equal(cfg.outputDirectory,'vercel-out');
  const rule=cfg.routes.find(r=>r.src==='^/app\\.[0-9a-f]{12}\\.js$');
  assert.ok(rule&&/immutable/.test(rule.headers['Cache-Control'])&&/charset=utf-8/.test(rule.headers['Content-Type']),'program file needs a long cache and utf-8');
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'sns-split-'));const out=path.join(tmp,'out');
  const info=JSON.parse(execFileSync(process.execPath,[builder,out],{cwd:root}).toString().trim().split('\n').pop());
  const src=fs.readFileSync(path.join(root,'index.html'),'utf8');
  const page=fs.readFileSync(path.join(out,'index.html'),'utf8'),js=fs.readFileSync(path.join(out,info.program),'utf8');
  assert.match(info.program,/^app\.[0-9a-f]{12}\.js$/);
  assert.ok(page.length<src.length/10,'page should be much smaller than the source');
  assert.equal(page.replace('<script src="/'+info.program+'"></script>','<script>'+js+'</script>'),src,'built page differs from the source');
  const sw=fs.readFileSync(path.join(out,'sw.js'),'utf8');
  assert.ok(sw.includes("'/"+info.program+"',"),'worker does not list the program file');
  assert.equal(sw.replace("  '/"+info.program+"',\n",''),fs.readFileSync(path.join(root,'sw.js'),'utf8'),'worker differs beyond the listed file');
  for(const f of ['release.json','landing.html','wholesale.js','vendor/supabase.min.js','assets/public.css'])assert.ok(fs.existsSync(path.join(out,f)),'missing '+f);
  // r153: Cloudflare Pages files, so the free host can be used later with the same build
  const cfh=fs.readFileSync(path.join(out,'_headers'),'utf8'),cfr=fs.readFileSync(path.join(out,'_redirects'),'utf8');
  assert.match(cfh,new RegExp('/'+info.program.replace(/\./g,'\\.')+'\\n  Cache-Control: public, max-age=31536000, immutable'));
  assert.match(cfh,/\/sw\.js\n  Cache-Control: no-cache/);assert.match(cfh,/X-Frame-Options: DENY/);
  // r173: على Cloudflare /index.html بيتحوّل لـ / (صفحة التعريف)، فالبرنامج لازم يتخدم من app.html بإعادة كتابة، والصفحات من غير .html
  assert.match(cfr,/^\/index\.html \/app 200$/m,'program served on /index.html');assert.match(cfr,/^\/ \/landing 200$/m);
  assert.doesNotMatch(cfr,/\.html 200/,'targets without .html (Cloudflare strips it and loops)');
  assert.equal(fs.readFileSync(path.join(out,'app.html'),'utf8'),page,'app.html is the built program page');
  assert.match(cfh,/\/index\.html\n  Cache-Control: no-cache/);
  // r170: إعدادات Cloudflare Worker بتنشر نفس مجلد البناء، والصفحات الغلط بتروح 404.html
  const wr=JSON.parse(fs.readFileSync(path.join(root,'wrangler.jsonc'),'utf8').replace(/^\s*\/\/.*$/mg,''));
  assert.equal(wr.assets.directory,'./vercel-out');assert.equal(wr.assets.not_found_handling,'404-page');assert.ok(!wr.main,'static files only, no server code');
  for(const f of ['tools','tests','supabase','REPORT-final.md','package.json'])assert.ok(!fs.existsSync(path.join(out,f)),'should not be published: '+f);

  // open it in a real browser
  const port=8790+Math.floor(Math.random()*90);
  const server=spawn('python3',['-m','http.server',String(port),'--bind','127.0.0.1'],{cwd:out,stdio:'ignore'});
  try{
    await new Promise(r=>setTimeout(r,800));
    let chromium;try{({chromium}=require('playwright'));}catch{({chromium}=require('@playwright/test'));}
    const exe=['/opt/pw-browsers/chromium','/opt/pw-browsers/chromium/chrome-linux/chrome'].find(p=>fs.existsSync(p));
    const browser=await chromium.launch(exe?{executablePath:exe}:{});
    const ctx=await browser.newContext();const p=await ctx.newPage();
    const errors=[];p.on('pageerror',e=>errors.push(String(e)));
    await p.route(/^https?:\/\/(?!127\.0\.0\.1)/,r=>r.abort());
    const url=`http://127.0.0.1:${port}/index.html`;
    await p.goto(url);await p.waitForFunction(()=>typeof window.render==='function'||typeof window.fatOn==='function',null,{timeout:20000});
    const release=await p.evaluate(()=>typeof SNS_RELEASE_ID==='string'?SNS_RELEASE_ID:'');
    assert.equal(release,JSON.parse(fs.readFileSync(path.join(out,'release.json'),'utf8')).release);
    await p.evaluate(()=>navigator.serviceWorker.ready);
    await p.reload();await p.waitForFunction(()=>!!navigator.serviceWorker.controller,null,{timeout:15000});
    const cached=await p.evaluate(async n=>{for(const k of await caches.keys()){const c=await caches.open(k);if(await c.match('/'+n))return true;}return false;},info.program);
    assert.ok(cached,'program file is not in the offline cache');
    await ctx.setOffline(true);await p.reload();
    await p.waitForFunction(()=>typeof SNS_RELEASE_ID==='string',null,{timeout:20000});
    await ctx.setOffline(false);
    assert.deepEqual(errors.filter(e=>!/Failed to fetch|NetworkError|net::|supabase|fetch/i.test(e)),[]);
    await browser.close();
  }finally{server.kill();fs.rmSync(tmp,{recursive:true,force:true});}
  console.log('PASS r141 hosting build: program in '+info.program+' ('+info.programBytes+' bytes), page '+info.pageBytes+' bytes, same as source when rejoined, cached for offline and opens offline');
})().catch(e=>{console.error(e);process.exitCode=1;});
