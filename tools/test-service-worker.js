const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync(require('node:path').join(__dirname,'../sw.js'),'utf8');
const cacheName=source.match(/^const CACHE = '([^']+)'/m)[1];
const events={},cache=new Map();let skipped=0,offline=true;const deleted=[];
const self={addEventListener:(name,fn)=>events[name]=fn,skipWaiting:async()=>{skipped++},clients:{claim:async()=>{},matchAll:async()=>[]}};
class BrowserRequest extends Request{constructor(input,opts){super(typeof input==='string'?new URL(input,'https://local.test'):input,opts);}}
vm.runInNewContext(source,{self,location:{origin:'https://local.test'},caches:{open:async()=>({addAll:async()=>{},put:async(req,res)=>cache.set(req,res),match:async key=>cache.get(key)}),keys:async()=>['sns-test-old',cacheName,'other-app-cache'],delete:async key=>{deleted.push(key);return true;}},Request:BrowserRequest,Response,URL,fetch:async()=>{if(offline)throw Error('offline');return new Response('synthetic shell');}});
(async()=>{
  let wait;events.install({waitUntil:p=>wait=p});await wait;assert.equal(skipped,1);
  events.activate({waitUntil:p=>wait=p});await wait;assert.deepEqual(deleted,['sns-test-old']);
  let response;events.fetch({request:new Request('https://local.test/index.html'),respondWith:p=>response=p});assert.match(await (await response).text(),/لا يوجد اتصال/);
  offline=false;events.fetch({request:new Request('https://local.test/index.html'),respondWith:p=>response=p});assert.equal(await (await response).text(),'synthetic shell');
  offline=true;events.fetch({request:new Request('https://local.test/index.html'),respondWith:p=>response=p});assert.equal(await (await response).text(),'synthetic shell');
  for(const url of ['https://local.test/rest/v1/v2_records','https://database.test/auth/v1/token']){let intercepted=false;events.fetch({request:new Request(url),respondWith:()=>intercepted=true});assert.equal(intercepted,false);}
  console.log('PASS isolated worker lifecycle, offline shell, network/cache recovery and no private-API interception; installed-device update still pending');
})().catch(error=>{console.error(error);process.exitCode=1});
