/* Pure validation rules. Embedded into index.html by tools/sync-finance-core.js. */
(function(root){
  'use strict';
  const digits=value=>String(value??'').replace(/[٠-٩]/g,char=>String(char.charCodeAt(0)-1632))
    .replace(/[۰-۹]/g,char=>String(char.charCodeAt(0)-1776));
  function amount(value){
    if(typeof value==='number'){
      if(!Number.isFinite(value)||value<=0||value>1000000000||!Number.isSafeInteger(Math.round(value*100)))return null;
      const rounded=Math.round((value+Number.EPSILON)*100)/100;
      return Math.abs(rounded-value)<1e-9?rounded:null;
    }
    const text=digits(value).trim().replace(/٬/g,',').replace(/٫/g,'.');
    if(!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(text))return null;
    return amount(Number(text.replace(/,/g,'')));
  }
  const payrollMonth=value=>/^\d{4}-(?:0[1-9]|1[0-2])$/.test(digits(value).trim());
  function validDate(value){
    if(!/^\d{4}-\d{2}-\d{2}$/.test(value||''))return false;
    const date=new Date(value+'T00:00:00Z');
    return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===value;
  }
  const dateText=date=>date.toISOString().slice(0,10);
  function calendarDate(year,month,day){
    const normalized=new Date(Date.UTC(year,month,1));
    const last=new Date(Date.UTC(normalized.getUTCFullYear(),normalized.getUTCMonth()+1,0)).getUTCDate();
    return dateText(new Date(Date.UTC(normalized.getUTCFullYear(),normalized.getUTCMonth(),Math.min(day,last))));
  }
  function recurringSchedule(row,today){
    if(!validDate(today)||!['daily','weekly','monthly','yearly'].includes(row.freq))return null;
    if(!row.lastCreated)return {due:today,cycle:today};
    const base=row.lastScheduledFor||row.lastCreated,anchor=row.anchorDate||row.lastCreated;
    if(!validDate(base)||!validDate(anchor))return null;
    const [year,month,day]=base.split('-').map(Number),[ay,am,ad]=anchor.split('-').map(Number);
    const [ty,tm]=today.split('-').map(Number);
    let due,cycle;
    if(row.freq==='monthly'){
      due=calendarDate(year,month,ad);cycle=calendarDate(ty,tm-1,ad);
      if(cycle>today)cycle=calendarDate(ty,tm-2,ad);
    }else if(row.freq==='yearly'){
      due=calendarDate(year+1,am-1,ad);cycle=calendarDate(ty,am-1,ad);
      if(cycle>today)cycle=calendarDate(ty-1,am-1,ad);
    }else{
      const interval=row.freq==='weekly'?7:1,basis=Date.parse(base+'T00:00:00Z');
      due=dateText(new Date(basis+interval*86400000));
      cycle=dateText(new Date(basis+Math.floor((Date.parse(today+'T00:00:00Z')-basis)/(interval*86400000))*interval*86400000));
    }
    return {due,cycle:cycle>=due?cycle:due};
  }
  const api=Object.freeze({digits,amount,payrollMonth,validDate,recurringSchedule});
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.SNSFinanceCore=api;
})(globalThis);
