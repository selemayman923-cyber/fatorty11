'use strict';
// r83: الخط محلي ومتخزن أوفلاين، وطبقة التصميم مبتخبيش أدوات الشغل
const fs=require('fs'),path=require('path'),assert=require('assert');
const root=path.join(__dirname,'..');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8'),sw=fs.readFileSync(path.join(root,'sw.js'),'utf8');
for(const script of ['arabic','latin'])for(const weight of [400,500,600,700]){
  // r178: الحروف اللاتيني بقت Inter (المواصفات: IBM Plex Sans Arabic للعربي و Inter للإنجليزي)
  const file=script==='latin'?`/assets/fonts/inter-latin-${weight}.woff2`:`/assets/fonts/plex-arabic-${script}-${weight}.woff2`;
  assert(fs.statSync(path.join(root,file)).size>5000,file+' missing');
  assert(sw.includes(`'${file}'`),file+' not precached');
  assert(html.includes(`url(${file})`),file+' not declared');
}
assert(fs.existsSync(path.join(root,'assets/fonts/OFL-IBM-Plex.txt')),'font licence missing');
assert(fs.existsSync(path.join(root,'assets/fonts/OFL-Inter.txt')),'Inter licence missing');
const head=html.slice(0,html.indexOf('</head>'));
assert(/<style id="snsFonts">[\s\S]*font-family:'SNS Plex'/.test(head),'font faces must load with the page head');
const layer=html.slice(html.indexOf('const SNS_R83_CSS=`'),html.indexOf('`;',html.indexOf('const SNS_R83_CSS=`')));
assert(layer.length>1000,'design layer missing');
for(const id of ['snsWarehouseManager','langBtn','snsNavToggle','pageTitle','fatNavSearch','topActions','posCheckoutBtn'])
  for(const rule of layer.match(new RegExp('#'+id+'(?![\\w-])[^{]*\\{[^}]*\\}','g'))||[])
    assert(rule.split('{')[0].includes('::')||!/display:none/.test(rule),id+' hidden by the design layer');
console.log('PASS r83 bundled font precached and declared, calm layer keeps working tools visible');
