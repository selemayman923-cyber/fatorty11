const { test, expect } = require('@playwright/test');
const { install } = require('./support/fabric-invariants');
test.use({ serviceWorkers: 'block', timezoneId: 'Africa/Cairo' });

// r114 — محاكاة شهرين: ساعة مزيفة، آخر الشهر، نص الليل، أعمار الديون، والتقفيلة ثابتة
async function openShop(page){
  await page.clock.install({time:new Date('2026-10-20T10:00:00+02:00')});
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.route(/^https?:\/\/(?!localhost[:/])/,route=>route.abort());
  await page.addInitScript(()=>{localStorage.setItem('fat_mode','online');localStorage.setItem('fat_nav_nudged','1');});
  await page.route('**/vendor/supabase.min.js',route=>route.fulfill({contentType:'application/javascript',
    body:"window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})}})};"}));
  await page.goto('/index.html');await expect(page.locator('#landing')).toBeVisible();
  await page.evaluate(()=>{hideLanding();hideAuthScreen();migrate();snsSetActivity('upholstery');
    Object.assign(db.settings,{company:'أقمشة النور',role:'manager',cashierMustShift:false,termsAccepted:true,_guideShown:true,activeBranch:'main',vat:0});
    db.branches=[{id:'main',name:'الفرع الرئيسي'},{id:'home',name:'مخزن البيت'}];SUB={plan:'pro',status:'active'};
    db.products=[{id:'rb',name:'فوم ريبوند ك70',cat:'إسفنج',qty:3,bq:{main:3},price:5000,cost:3000,upholstery:{kind:'foam',density:70}},
      {id:'half',name:'نص لوح فوم 18 سم',cat:'إسفنج',unit:'لوح',qty:4,bq:{main:0,home:4},price:800,cost:500},
      {id:'r1',name:'قطيفة ملكي',cat:'أقمشة',unit:'متر',qty:60,bq:{main:60},cost:80,price:140,upholstery:{kind:'fabric',roll:'T-7',color:'كحلي'}},
      {id:'st',name:'ستارة 10 سم',cat:'إكسسوارات',unit:'قطعة',qty:300,bq:{main:300},cost:200,price:310,packSize:50,variants:['أبيض','بيج']}];
    db.customers=[{id:'w1',name:'ورشة الأمل',phone:'01100000000',balance:0},{id:'w2',name:'ورشة النور',phone:'01200000000',balance:0}];_rebuildCustIdx();
    window.confirmBox=async()=>true;window.__wa=[];window.waSendMsg=(phone,msg)=>window.__wa.push(msg);db.settings.ownerPhone='01000000001';window.__printed=[];
    window.open=()=>{const doc={html:'',open(){},write(h){this.html+=h;},close(){window.__printed.push(this.html);}};return {document:doc,focus(){},print(){},close(){},closed:false};};
    _rebuildProdIdx();applyBrand();applyLang();go('pos');});
  return errors;
}










const { rng, setup, plan } = require('./support/fabric-chaos');

test('two months of shop days: closings stay frozen, debts age into the right bucket, average cost is weighted',async({page})=>{
  test.setTimeout(900000);
  const errors=await openShop(page);
  await page.evaluate(setup);
  await install(page);
  const r=rng(2026),days=[],log=[];
  const start=new Date('2026-10-20T10:00:00+02:00');
  const zOf=d=>page.evaluate(d=>{window._zDate=d;go('zreport');const t=document.getElementById('content').innerText;
    const pick=label=>{const m=t.match(new RegExp(label+'\\s*([\\d,]+\\.\\d\\d)'));return m?m[1]:null;};
    return {count:(t.match(/عدد الفواتير\s*(\d+)/)||[])[1],sales:pick('إجمالي المبيعات'),collected:pick('المحصّل فعليًا'),credit:pick('آجل اليوم')};},d);
  const agingCheck=async label=>{
    const res=await page.evaluate(()=>{const now=new Date(today()+'T12:00:00');const mine={};
      for(const s of db.sales){if(s.voided||!s.customerId||!((+s.dueAmount||0)>0.009))continue;
        const age=Math.round((now-new Date(s.date+'T12:00:00'))/864e5);const k=age<=30?0:age<=60?1:age<=90?2:3;
        (mine[s.customerId]=mine[s.customerId]||[0,0,0,0])[k]+=+s.dueAmount;}
      const app={};for(const row of fatAgingRows('cust')){const c=db.customers.find(c=>c.name===row.name);if(c)app[c.id]={b:row.b.map(v=>Math.round(v*100)/100),total:Math.round(row.total*100)/100,bal:Math.round(c.balance*100)/100};}
      for(const [id,b] of Object.entries(mine)){const c=findCustomer(id);let credit=b.reduce((x,y)=>x+y,0)-Math.max(0,c.balance);
        for(let i=3;i>=0&&credit>1e-7;i--){const used=Math.min(b[i],credit);b[i]-=used;credit-=used;}
        if(b.reduce((x,y)=>x+y,0)<=0.009)delete mine[id];}
      for(const k in mine)mine[k]=mine[k].map(v=>Math.round(v*100)/100);
      return {mine,app};});
    for(const [id,b] of Object.entries(res.mine)){expect(res.app[id]?.b,`${label} buckets ${id}`).toEqual(b);expect(res.app[id].total,`${label} total ${id}`).toBe(res.app[id].bal);}
    return res;};
  for(let day=0;day<64;day++){
    const at=new Date(start.getTime()+day*864e5);
    await page.clock.setFixedTime(at);
    const today=await page.evaluate(()=>today());
    for(let k=0;k<8;k++){
      let [op,args]=plan(r);if(op==='voidSale')op='expense',args={amount:30}; // void بيغيّر يوم قديم بالتصميم — اتفحص في الفوضى
      const result=await page.evaluate(async([op,args])=>{try{return await __ops[op](args);}catch(e){return 'THROW '+e.message;}},[op,args]);
      log.push(`${today} ${op} → ${result}`);
      const bad=await page.evaluate(()=>__inv());
      if(bad.length||String(result).startsWith('THROW')||result==='OVERSOLD')throw new Error(`day ${today}: ${JSON.stringify(bad)}\n${log.slice(-5).join('\n')}`);
    }
    days.push([today,await zOf(today)]);
    if(day===30)await agingCheck('day 31');
  }
  // midnight in Cairo: a sale at 00:20 on the 1st belongs to the 1st, one at 23:50 to the 31st
  for(const [when,expected] of [['2026-12-31T23:50:00+02:00','2026-12-31'],['2027-01-01T00:20:00+02:00','2027-01-01']]){
    await page.clock.setFixedTime(new Date(when));
    const res=await page.evaluate(()=>__ops.sale({kind:'simple',pid:'zp',n:1,pay:'cash'}));
    expect(res).toContain('sold');
    expect(await page.evaluate(()=>db.sales.at(-1).date)).toBe(expected);
  }
  await agingCheck('day 61+');
  // every past closing reads the same as on its own night
  for(const [d,z] of days)expect(await zOf(d),'closing of '+d).toEqual(z);
  // the sum of daily closings = all sales (none voided here)
  const sum=days.reduce((s,[,z])=>s+Number(String(z.sales).replace(/,/g,'')),0);
  const all=await page.evaluate(d=>db.sales.filter(s=>!s.voided&&s.date<=d).reduce((s,x)=>s+(+x.total||0),0),days.at(-1)[0]);
  expect(Math.round(sum*100)).toBe(Math.round(all*100));
  // weighted average cost after three purchases at different prices
  const cost=await page.evaluate(async()=>{const p=findProduct('r2');const steps=[];
    for(const price of [100,130,160]){const q0=p.qty,c0=p.cost;await __ops.purchase({pid:'r2',qty:10,main:10,price,pay:'cash'});steps.push([(q0*c0+10*price)/(q0+10),p.cost]);}
    return steps;});
  for(const [expected,actual] of cost)expect(actual).toBeCloseTo(expected,6);
  expect(errors).toEqual([]);
});
