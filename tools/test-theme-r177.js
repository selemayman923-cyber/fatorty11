// r177: الشكل الجديد (هادي ومرتب بنفس ألوان SNS): الرقم السالب في كروت الأرقام بيتعلّم، وطبقة التصميم فيها القواعد الجديدة،
// وأحجام الزراير على الموبايل زي ما هي (مفيش قاعدة جديدة بتغيّر الارتفاع).
const assert=require('node:assert/strict');const fs=require('node:fs');const vm=require('node:vm');
const html=fs.readFileSync(process.argv[2]||'index.html','utf8');
const fn=html.match(/function snsDashboardMetric\(label,value,caption\)\{[\s\S]*?\n\}/)[0];
const ctx={esc:s=>String(s)};vm.createContext(ctx);vm.runInContext(fn+';this.f=snsDashboardMetric;',ctx);
assert.match(ctx.f('رصيد الخزنة','-82,889.46 ج.م',''),/class="card sns-metric is-negative"/);
assert.match(ctx.f('رصيد الخزنة','−500 ج.م',''),/is-negative/);
assert.doesNotMatch(ctx.f('المبيعات','264,573.59 ج.م',''),/is-negative/);
assert.doesNotMatch(ctx.f('هامش','12-5','') ,/is-negative/);
const css=html.slice(html.indexOf('const SNS_R83_CSS=`'),html.indexOf('`;',html.indexOf('const SNS_R83_CSS=`')));
for(const rule of ['.card.sns-metric.is-negative .val','body.dark .topbar{background:color-mix','html body:not(.dark) #topActions .btn-ghost{background:#EEF2F7','--shadow:0 1px 2px rgba(16,24,40,.04)','.card.sns-metric::before'])assert.ok(css.includes(rule),'missing rule: '+rule);
const r177=css.slice(css.indexOf('/* ═══ r177:'));
assert.doesNotMatch(r177,/(min-height|height|font-size)\s*:/,'theme layer must not change sizes');
console.log('PASS r177 theme: negative metric flagged, calm theme rules present, no size changes in the theme layer');
