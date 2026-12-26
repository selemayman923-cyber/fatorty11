// r114 — ثوابت محل الأقمشة: بتتنادى بعد كل عملية في اختبارات اليوم والفوضى والشهر.
// install(page) بتاخد صورة البداية (أرصدة المخازن وعدد حركات المخزون) وبتعرّف window.__inv() اللي بترجّع قايمة المخالفات.
async function install(page){
  await page.evaluate(()=>{
    const clone=value=>JSON.parse(JSON.stringify(value||{}));
    window.__invBase={bq:Object.fromEntries((db.products||[]).map(p=>[p.id,clone(p.bq)])),moves:(db.stockMoves||[]).length};
    window.__inv=()=>{
      const bad=[],near=(a,b,eps=0.0051)=>Math.abs((+a||0)-(+b||0))<=eps,num=v=>Number.isFinite(+v);
      // 1) المخزون: مجموع المخازن = الإجمالي، ومفيش سالب
      for(const p of db.products){
        const sum=Object.values(p.bq||{}).reduce((s,v)=>s+(+v||0),0);
        if(!near(sum,p.qty,1e-6))bad.push(`bq≠qty ${p.id}: ${sum} vs ${p.qty}`);
        for(const [b,v] of Object.entries(p.bq||{}))if(+v<-1e-9)bad.push(`negative ${p.id}@${b}: ${v}`);
        if(!num(p.cost)||+p.cost<0)bad.push(`bad cost ${p.id}: ${p.cost}`);
      }
      // 2) حركة المخزون: من صورة البداية، مجموع الحركات لكل صنف ومخزن = التغيير في الرصيد
      const delta={};
      for(const m of db.stockMoves.slice(__invBase.moves)){
        if(!m.branch){bad.push(`stock move without warehouse ${m.id} ${m.note||''}`);continue;}
        const k=m.pid+'@'+m.branch;delta[k]=(delta[k]||0)+(+m.delta||0);
      }
      for(const p of db.products){
        const branches=new Set([...Object.keys(p.bq||{}),...Object.keys(__invBase.bq[p.id]||{})]);
        for(const b of branches){
          const change=(+(p.bq||{})[b]||0)-(+(__invBase.bq[p.id]||{})[b]||0),moved=delta[p.id+'@'+b]||0;
          if(!near(change,moved,1e-6))bad.push(`moves≠stock ${p.id}@${b}: moved ${moved} vs changed ${change}`);
        }
      }
      // 3) القيود متوازنة
      if(!fatTrialBalance('','').balanced)bad.push('trial balance not balanced');
      // 4) العملاء والموردين: الرصيد = الكشف
      for(const c of db.customers){let bal=0;for(const r of snsPartyStatementRows('customer',c))bal+=(+r.debit||0)-(+r.credit||0);
        if(!near(bal,c.balance))bad.push(`customer ${c.id} statement ${bal} vs balance ${c.balance}`);}
      for(const s of db.suppliers||[]){let bal=0;for(const r of snsPartyStatementRows('supplier',s))bal+=(+r.debit||0)-(+r.credit||0);
        if(!near(-bal,s.balance))bad.push(`supplier ${s.id} statement ${-bal} vs balance ${s.balance}`);}
      // 5) الفواتير: أرقام سليمة، والآجل بين صفر والإجمالي
      for(const s of db.sales){
        if(!num(s.total)||(s.profit!=null&&!num(s.profit)))bad.push(`sale ${s.no} NaN total/profit`);
        if(!s.voided&&(+s.dueAmount||0)<-0.005)bad.push(`sale ${s.no} negative due ${s.dueAmount}`);
        if(!s.voided&&(+s.dueAmount||0)>(+s.total||0)+0.005)bad.push(`sale ${s.no} due ${s.dueAmount} > total ${s.total}`);
      }
      // 6) الخزينة: مفيش NaN، والدرج النقدي مش سالب
      const accts={};for(const m of db.cash||[]){if(!num(m.amount))bad.push(`cash NaN ${m.id}`);const a=m.acct||'cash';accts[a]=(accts[a]||0)+(m.type==='in'?1:-1)*(+m.amount||0);}
      if((accts.cash||0)<-0.005)bad.push(`cash drawer negative ${accts.cash}`);
      // 7) الترقيم: مفيش رقم متكرر
      const dup=(rows,key)=>{const seen=new Set();for(const r of rows){const k=key(r);if(seen.has(k))return k;seen.add(k);}return null;};
      const ds=dup(db.sales,s=>(s.devNo||'')+'#'+s.no);if(ds)bad.push('duplicate sale number '+ds);
      const dr=dup(db.returns||[],r=>r.no);if(dr)bad.push('duplicate return number '+dr);
      // 8) الحجز: المحجوز النشط مايعدّيش الرصيد
      for(const p of db.products)for(const b of Object.keys(p.bq||{})){const held=snsStockHeld(p.id,b);if(held>(+p.bq[b]||0)+1e-6)bad.push(`held ${held} > stock ${p.bq[b]} ${p.id}@${b}`);}
      return bad;
    };
  });
}
module.exports={install};
