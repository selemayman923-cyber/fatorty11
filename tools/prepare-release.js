#!/usr/bin/env node
/* Build from one authoritative runtime tree; verify every copy before delivery. */
const fs=require('node:fs/promises');const path=require('node:path');const {createHash}=require('node:crypto');
const runtime=['index.html','sw.js','wholesale.js','manifest.json','assets','vendor','landing.html','terms.html','privacy.html','refund.html','disclaimer.html','404.html','offline-license-public.json','vercel.json','robots.txt','sitemap.xml'];
async function files(dir){const result=[];for(const e of await fs.readdir(dir,{withFileTypes:true})){if(e.isDirectory())result.push(...(await files(path.join(dir,e.name))).map(p=>e.name+'/'+p));else result.push(e.name);}return result.sort();}
async function main(){
  const root=path.resolve(__dirname,'..'),out=path.join(root,'dist-release');
  require('node:child_process').execFileSync(process.execPath,[path.join(__dirname,'sync-finance-core.js'),'--check'],{stdio:'inherit'});
  const html=await fs.readFile(path.join(root,'index.html'),'utf8'),sw=await fs.readFile(path.join(root,'sw.js'),'utf8');
  const release=html.match(/const SNS_RELEASE_ID='([^']+)';/)?.[1];
  if(!release||!sw.includes('v'+release.match(/r(\d+)$/)?.[1]))throw Error('Application and service worker releases do not match');
  await fs.rm(out,{recursive:true,force:true});await fs.mkdir(out);
  for(const entry of runtime)await fs.cp(path.join(root,entry),path.join(out,entry),{recursive:true});
  const entries=await files(out),hashes=[];
  for(const entry of entries){const source=await fs.readFile(path.join(root,entry)),copy=await fs.readFile(path.join(out,entry));if(!source.equals(copy))throw Error('Runtime differs: '+entry);hashes.push(createHash('sha256').update(copy).digest('hex')+'  '+entry);}
  const metadata={release,sourceCommit:'dc06c9b94f50a63dca606b9564e8a23cb4865949',source:'User-supplied archive; local r139 round: independent review fixes: paid-invoice shortage stays as supplier credit, cheques table in day close, recount question, account classes, cash flow, cheque account name, request polling cache; not a new Git commit',parentRelease:'r138',parentArchiveSha256:'unrecorded',files:entries.length};
  await fs.writeFile(path.join(out,'release.json'),JSON.stringify(metadata,null,2)+'\n');
  hashes.push(createHash('sha256').update(await fs.readFile(path.join(out,'release.json'))).digest('hex')+'  release.json');
  await fs.writeFile(path.join(out,'SHA256SUMS.txt'),hashes.join('\n')+'\n');
  await fs.writeFile(path.join(root,'release.json'),JSON.stringify(metadata,null,2)+'\n');
  await fs.writeFile(path.join(root,'SHA256SUMS.txt'),hashes.join('\n')+'\n');
  console.log(JSON.stringify(metadata));
}
main().catch(error=>{console.error(error);process.exitCode=1;});
