#!/usr/bin/env node
/* Hosting build (r141): the same files the release ships, with the program moved out of index.html
   into /app.<hash>.js so the browser can keep it compiled between openings.
   The source index.html is not changed; every check below must pass or nothing is written. */
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const root=path.resolve(__dirname,'..');
const out=path.resolve(root,process.argv[2]||'vercel-out');
const runtime=['index.html','sw.js','wholesale.js','manifest.json','assets','vendor','landing.html','terms.html','privacy.html','refund.html','disclaimer.html','404.html','offline-license-public.json','vercel.json','robots.txt','sitemap.xml','release.json','SHA256SUMS.txt'];
const fail=m=>{console.error('build-vercel: '+m);process.exit(1);};

function split(html){
  const blocks=[];const re=/<script>([\s\S]*?)<\/script>/g;let m;
  while((m=re.exec(html)))blocks.push({at:m.index,whole:m[0],js:m[1]});
  const big=blocks.filter(b=>b.js.length>1e6);
  if(big.length!==1)fail('expected exactly one large program block, found '+big.length);
  const b=big[0];
  if(/<\/script/i.test(b.js))fail('program text contains a closing script tag');
  const hash=createHash('sha256').update(b.js).digest('hex').slice(0,12);
  const name='app.'+hash+'.js';
  const tag='<script src="/'+name+'"></script>';
  const page=html.slice(0,b.at)+tag+html.slice(b.at+b.whole.length);
  if(page.slice(0,b.at)+'<script>'+b.js+'</script>'+page.slice(b.at+tag.length)!==html)fail('round trip differs');
  return {page,js:b.js,name};
}
function patchWorker(sw,name){
  const marker="  '/index.html',\n";
  if(sw.split(marker).length!==2)fail('service worker asset list marker not found once');
  const next=sw.replace(marker,marker+"  '/"+name+"',\n");
  if(!/IMMUTABLE_APP/.test(next))fail('service worker has no cache-first rule for the program file');
  return next;
}

if(require.main===module){
  for(const f of runtime)if(!fs.existsSync(path.join(root,f)))fail('missing '+f);
  const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
  const {page,js,name}=split(html);
  const sw=patchWorker(fs.readFileSync(path.join(root,'sw.js'),'utf8'),name);
  fs.rmSync(out,{recursive:true,force:true});fs.mkdirSync(out,{recursive:true});
  for(const f of runtime)fs.cpSync(path.join(root,f),path.join(out,f),{recursive:true});
  fs.writeFileSync(path.join(out,'index.html'),page);
  fs.writeFileSync(path.join(out,name),js);
  fs.writeFileSync(path.join(out,'sw.js'),sw);
  // r153: نفس الناتج يشتغل على Cloudflare Pages المجاني لو المالك نقل الاستضافة (Vercel بيتجاهل الملفين دول)
  fs.writeFileSync(path.join(out,'_headers'),cloudflareHeaders(name));
  fs.writeFileSync(path.join(out,'_redirects'),cloudflareRedirects());
  // r173: Cloudflare Pages بيحوّل /index.html لـ / (واللي بيفتح صفحة التعريف)، فالبرنامج بيتخدم من app.html بنفس المحتوى
  fs.writeFileSync(path.join(out,'app.html'),page);
  // the copies must be byte-identical to the source, apart from the two files changed above
  const back=fs.readFileSync(path.join(out,name),'utf8');
  if(back!==js)fail('program file differs after writing');
  console.log(JSON.stringify({out:path.relative(root,out)||'.',program:name,programBytes:Buffer.byteLength(js),pageBytes:Buffer.byteLength(page)}));
}
function cloudflareHeaders(program){
  return ['/*','  X-Content-Type-Options: nosniff','  X-Frame-Options: DENY','  Referrer-Policy: strict-origin-when-cross-origin','  Permissions-Policy: camera=(self), microphone=(), geolocation=()',
    '/sw.js','  Cache-Control: no-cache','/release.json','  Cache-Control: no-cache','/index.html','  Cache-Control: no-cache','  X-Robots-Tag: noindex, follow',
    '/'+program,'  Cache-Control: public, max-age=31536000, immutable','  Content-Type: application/javascript; charset=utf-8',''].join('\n');
}
function cloudflareRedirects(){
  // r173: من غير .html في الهدف (Cloudflare بيشيلها لوحده، ومعاها كان /privacy بيلف على نفسه)
  return ['/index.html /app 200','/ /landing 200',''].join('\n');
}
module.exports={split,patchWorker,cloudflareHeaders,cloudflareRedirects};
