// r171: بحث الكاشير: أرقام عربي (١٢٠×٢٠٠، ٣٠)، و120x200 / 120*200 زي 120×200، و«اسفنج» يلاقي الفوم؛ والهمزات والتاء المربوطة زي ما هي.
const assert=require('node:assert/strict');
const {ids,createAccountingDatabase}=require('./accounting-postgres-fixture');const {createShopApp}=require('./shop-app-fixture');
(async()=>{const pg=await createAccountingDatabase();const day=(await pg.query('select current_date::text d')).rows[0].d;
  const A=createShopApp(pg,ids.owner,'manager');A.day(day);A.online(false);
  A.call(()=>{snsSetActivity('upholstery');db.products=[
    {id:'a',name:'فوم أصفر / ليموني 5 سم | 120×200 سم | كثافة 22',cat:'فوم',unit:'قطعة',qty:5,bq:{main:5},price:455},
    {id:'b',name:'فوم كحلي 5 سم | 120×200 سم | كثافة 30',cat:'فوم',unit:'قطعة',qty:5,bq:{main:5},price:600},
    {id:'c',name:'فوم ريبوند 18 سم | 120×195 سم | كثافة 80',cat:'فوم',unit:'قطعة',qty:2,bq:{main:2},price:2000},
    {id:'d',name:'قطيفة بيج',cat:'أقمشة',unit:'متر',qty:30,bq:{main:30},price:140}];_rebuildProdIdx();});
  const find=q=>A.call(q=>db.products.filter(p=>snsPosMatches(p,q)).map(p=>p.id).join(','),q);
  assert.equal(find('120x200'),'a,b');assert.equal(find('120X200'),'a,b');assert.equal(find('120*200'),'a,b');assert.equal(find('120 × 200'),'a,b');
  assert.equal(find('١٢٠×٢٠٠'),'a,b');assert.equal(find('كثافة ٣٠'),'b');assert.equal(find('كثافه 30'),'b');
  assert.equal(find('اسفنج'),'a,b,c');assert.equal(find('إسفنج كحلي'),'b');assert.equal(find('الاسفنج 120x195'),'c');
  assert.equal(find('ليمونى'),'a');assert.equal(find('قطيفه'),'d');assert.equal(find('فوم'),'a,b,c');assert.equal(find('سوفت'),'');
  // كمان الشاشة نفسها
  const shown=A.call(()=>{go('pos');renderPosGrid('١٢٠x٢٠٠');return document.getElementById('posGrid').textContent;});assert.match(shown,/كحلي/);
  assert.deepEqual(A.errors||[],[]);console.log('pos search r171 OK');process.exit(0);
})().catch(e=>{console.error(e);process.exit(1);});
