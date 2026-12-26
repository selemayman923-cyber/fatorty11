(() => {
  const query=new URL(location.href).searchParams;
  const strings=document.querySelectorAll('[data-ar][data-en]');
  const plans=[
    ['starter','ستارتر','Starter',299,'25 صنفًا · مستخدمان · فرع واحد','25 items · 2 users · 1 branch'],
    ['growth','النمو','Growth',699,'80 صنفًا · 5 مستخدمين · 3 فروع','80 items · 5 users · 3 branches'],
    ['pro','المحترفين','Pro',1499,'أصناف غير محدودة · 15 مستخدمًا · 7 فروع','Unlimited items · 15 users · 7 branches']
  ];
  let language=query.get('lang')==='en'?'en':query.get('lang')==='ar'?'ar':null;
  if(!language)try{language=localStorage.getItem('sns_public_lang')==='en'?'en':'ar';}catch(error){language='ar';}
  let months=1;
  const tr=(ar,en)=>language==='ar'?ar:en;
  const money=amount=>new Intl.NumberFormat(language==='ar'?'ar-EG':'en-EG',{
    style:'currency',currency:'EGP',maximumFractionDigits:2
  }).format(amount);
  function destination(mode,plan=''){
    const url=new URL('/index.html',location.origin);
    url.searchParams.set('snsAuth',mode);
    url.searchParams.set('lang',language);
    if(plan){url.searchParams.set('snsPlan',plan);url.searchParams.set('snsMonths',String(months));}
    const offer=query.get('snsPlanOffer');
    if(offer)url.searchParams.set('snsPlanOffer',offer);
    return url.pathname+url.search;
  }
  function render(){
    document.documentElement.lang=language;
    document.documentElement.dir=language==='ar'?'rtl':'ltr';
    strings.forEach(node=>{node.textContent=node.dataset[language];});
    const button=document.querySelector('[data-language]');
    button.textContent=tr('EN','عربي');
    button.setAttribute('aria-label',tr('English','العربية'));
    document.querySelectorAll('[data-entry]').forEach(link=>link.href=destination(link.dataset.entry));
    document.querySelectorAll('[data-term]').forEach(item=>{
      const selected=Number(item.dataset.term)===months;
      item.classList.toggle('primary',selected);
      item.setAttribute('aria-pressed',String(selected));
    });
    if(!document.getElementById('public-plans'))return;
    const fee={1:1,6:.90,12:.80,24:.70}[months];
    const host=document.getElementById('public-plans');
    host.replaceChildren(...plans.map(([id,ar,en,price,arDetails,enDetails])=>{
      const card=document.createElement('article');
      card.className='card';
      const name=document.createElement('h3'),cost=document.createElement('p'),details=document.createElement('p'),link=document.createElement('a');
      name.textContent=tr(ar,en);
      cost.className='price';cost.textContent=money(price*fee)+' / '+tr('شهر','month');
      const total=document.createElement('p');
      total.className='billing-total';total.textContent=tr('إجمالي الفترة: ','Period total: ')+money(price*months*fee)+' / '+months+' '+tr('شهر','months');
      details.textContent=tr(arDetails,enDetails);
      link.className='btn';link.href=destination('signup',id);
      link.textContent=tr('اختار الباقة','Choose plan');
      card.append(name,cost,total,details,link);
      return card;
    }));
  }
  document.querySelector('[data-language]').addEventListener('click',()=>{
    language=language==='ar'?'en':'ar';
    try{localStorage.setItem('sns_public_lang',language);}catch(error){}
    render();
  });
  document.querySelectorAll('[data-term]').forEach(button=>button.addEventListener('click',()=>{months=Number(button.dataset.term);render();}));
  render();
  const authQuery=['code','error','error_code','error_description','type','token_hash'];
  const authCallback=authQuery.some(key=>query.has(key))||/(?:^|[&#])(?:access_token|error_code|type)=/.test(location.hash);
  if(query.has('snsPlanOffer')||authCallback){
    const url=new URL(destination('signin'),location.origin);
    for(const key of authQuery)if(query.has(key))url.searchParams.set(key,query.get(key));
    url.hash=location.hash;
    location.replace(url.href);
  }
})();
