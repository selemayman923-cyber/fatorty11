// r178: الشكل الجديد (SNS PRO) — طبقة تصميم بتتقفل وتتفتح من غير ما تلمس الحسابات.
// 1) كل قواعد الطبقة تحت body.sns-pro، فالشكل الكلاسيكي (db.settings.uiClassic) بيرجع زي ما كان بالظبط.
// 2) كروت لوحة التحكم أرقامها من نفس البيانات (مفيش أرقام وهمية)، والسالب بيتعلّم.
// 3) أيقونة الكارت في style بعلامات تنصيص مفردة (الـURL فيه علامات مزدوجة كانت بتكسر الـattribute).
// 4) اختيار «الجديد/الكلاسيكي» بيحفظ في الإعدادات وبيشيل/يرجّع كلاس sns-pro.
const assert=require('node:assert/strict');const fs=require('node:fs');const vm=require('node:vm');
const html=fs.readFileSync(process.argv[2]||'index.html','utf8');
const grab=(name)=>{const i=html.indexOf('function '+name+'(');assert.ok(i>=0,'missing function '+name);
  let d=0,j=html.indexOf('{',i);for(let k=j;k<html.length;k++){if(html[k]==='{')d++;else if(html[k]==='}'){d--;if(!d)return html.slice(i,k+1);}}};
const tpl=(name)=>{const i=html.indexOf('const '+name+'=`');assert.ok(i>=0,'missing '+name);return html.slice(i+name.length+8,html.indexOf('`;',i));};

// يقسم المحدد عند الفواصل اللي برّه الأقواس بس (:is(a,b) فاصلها جوّه ومش محدد جديد)
const splitTop=sel=>{const out=[];let depth=0,cur='';for(const ch of sel){if(ch==='(')depth++;else if(ch===')')depth--;if(ch===','&&depth===0){out.push(cur);cur='';}else cur+=ch;}out.push(cur);return out;};
assert.deepEqual(splitTop('html body.sns-pro x :is(a,b),html body.sns-pro y'),['html body.sns-pro x :is(a,b)','html body.sns-pro y']);
// 1) النطاق
for(const name of ['SNS_PRO_CSS','SNS_PRO_DASH_CSS','SNS_PRO_POS_CSS','SNS_PRO_LIST_CSS']){
  const css=tpl(name).replace(/\/\*[\s\S]*?\*\//g,'');
  const blocks=css.replace(/@media[^{]*\{/g,'').split('}').map(b=>b.split('{')).filter(b=>b[0].trim());
  assert.ok(blocks.length>(name==='SNS_PRO_CSS'?20:3),name+' too small');
  for(const [sel,body] of blocks){
    if(/^:root$/.test(sel.trim()))continue;
    for(const raw of splitTop(sel)){const part=raw.trim();
      if(/^(html )?body:not\(\.sns-pro\)/.test(part)){assert.match(body,/^\s*display:\s*none(!important)?;?\s*$/,`${name}: classic-only rule may only hide: «${part}»`);continue;}
      assert.match(part,/^html(\[dir=(rtl|ltr)\])? body\.sns-pro\b/,`${name}: unscoped selector «${part}»`);}
  }
}

// 2 + 3) الكروت
const ctx={esc:s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),
  money:v=>(+v).toFixed(2)+' ج.م',L:(a)=>a,r2:v=>Math.round(v*100)/100,today:()=>'2026-12-31',
  addDays:(d,n)=>{const x=new Date(d+'T00:00:00Z');x.setUTCDate(x.getUTCDate()+n);return x.toISOString().slice(0,10);},
  SNS_LUCIDE:{sales:'<path d="M1 1"/>',reports:'<path/>',expenses:'<path/>',forecast:'<path/>',customers:'<path/>',suppliers:'<path/>'},
  snsViewAccess:()=> 'open',fatShowsInStock:()=>true,cashBalance:()=>-700,bankBalance:id=>id==='b1'?200:0,
  fatFinStatements:(f,t)=>({revenue:1000,expenses:1250,netProfit:-250}),
  bf:a=>a.filter(x=>!x.voided),
  db:{sales:[{date:'2026-12-30',total:600},{date:'2026-12-31',total:400},{date:'2026-12-01',total:9999},{date:'2026-12-31',total:50,voided:true}],
      banks:[{id:'b1'}],customers:[{balance:300},{balance:-40},{balance:0}],suppliers:[{balance:500}],cash:[],products:[{name:'أ',qty:1,min:5},{name:'ب',qty:9,min:5}]}};
vm.createContext(ctx);
vm.runInContext(['snsLucideUrl','snsProKpi','snsProDashboardData','snsProKpisHtml','snsProLowStockHtml'].map(grab).join('\n')+';this.data=snsProDashboardData;this.kpis=snsProKpisHtml;this.kpi=snsProKpi;this.low=snsProLowStockHtml;',ctx);
const d=ctx.data();
assert.equal(d.salesTotal,1000,'sales = last 7 days, voided excluded');
assert.equal(d.salesCount,2);
assert.equal(d.customers.total,300,'customer balances = positive balances only');
assert.equal(d.customers.count,1);
assert.equal(d.suppliers.total,500);
assert.equal(d.funds,-500,'cash + banks, same as the old card');
assert.equal(d.low.length,1,'only items at or under their minimum');
const out=ctx.kpis(d);
for(const label of ['إجمالي المبيعات','الإيرادات','المصروفات والتكلفة','صافي الربح','رصيد الخزنة والحسابات','ذمم العملاء','مستحقات الموردين'])assert.ok(out.includes(label),'missing card '+label);
assert.match(out,/sns-kpi is-neg[\s\S]*صافي الربح/,'negative net profit flagged');
const card=label=>out.split('</article>').find(c=>c.includes(label));
assert.match(card('رصيد الخزنة والحسابات'),/class="sns-kpi is-neg"/,'negative cash flagged');
assert.doesNotMatch(card('إجمالي المبيعات'),/is-neg/);
assert.match(ctx.kpi('sales','x',5,''),/style='--ic:url\("data:image\/svg\+xml,/,'icon style must use single quotes');
assert.match(out,/<bdi>1000\.00 ج\.م<\/bdi>/,'numbers wrapped in bdi');
// من غير صلاحية الحسابات: مفيش كروت أرباح
ctx.snsViewAccess=v=>v==='ledger'?'locked':'open';
const noLedger=ctx.kpis(ctx.data());
assert.ok(!noLedger.includes('صافي الربح')&&noLedger.includes('إجمالي المبيعات'),'profit cards follow the ledger permission');

// 4) الاختيار
const tog=grab('snsSetUiClassic');
const body={classList:{set:new Set(['sns-pro']),toggle(c,on){on?this.set.add(c):this.set.delete(c);},contains(c){return this.set.has(c);}}};
let saved=0;const c2={db:{settings:{}},save:()=>saved++,document:{body,head:{lastElementChild:null,appendChild(){}},getElementById:()=>({}),querySelectorAll:()=>[]},
  renderNav(){},go(){},current:'dashboard',SNS_PRO_CSS:'',snsLucideUrl:()=>'none'};
vm.createContext(c2);
vm.runInContext(grab('snsProActive')+'\n'+grab('snsProStyle')+'\n'+tog+';this.set=snsSetUiClassic;',c2);
c2.set(true);assert.equal(c2.db.settings.uiClassic,true);assert.equal(body.classList.contains('sns-pro'),false,'classic removes sns-pro');
c2.set(false);assert.equal(body.classList.contains('sns-pro'),true,'new look restores sns-pro');assert.equal(saved,2,'choice is saved');
assert.match(tpl('SNS_PRO_UI_CSS'),/max-width:899px\)\{\.sns-ui-row button\{min-height:44px/,'mobile buttons ≥44px');
console.log('PASS r178 pro ui: layer scoped to body.sns-pro, dashboard cards from real data (negative flagged, bdi, permissions), classic switch saved');
