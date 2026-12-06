const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),file=path.join(root,'index.html');
const start='/* SNS_FINANCE_CORE_START */',end='/* SNS_FINANCE_CORE_END */';
const html=fs.readFileSync(file,'utf8'),core=fs.readFileSync(path.join(root,'src/finance-core.js'),'utf8').trim();
const block=start+'\n'+core+'\n'+end;
const pattern=/\/\* SNS_FINANCE_CORE_START \*\/[\s\S]*?\/\* SNS_FINANCE_CORE_END \*\//;
if(!pattern.test(html))throw Error('Missing finance core embedding markers');
const generated=html.replace(pattern,block);
if(process.argv.includes('--check')){if(generated!==html)throw Error('Finance core differs from embedded runtime; run node tools/sync-finance-core.js');console.log('PASS canonical finance core matches the embedded runtime');}
else fs.writeFileSync(file,generated);
