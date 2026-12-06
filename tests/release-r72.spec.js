const {test,expect}=require('@playwright/test');const {boot}=require('./support/shop');
test.use({serviceWorkers:'block'});
test('cancelling an advance account picker leaves no debt or cash movement',async({page})=>{
  await boot(page);const state=await page.evaluate(async()=>{
    db.employees=[{id:'e',name:'موظف',salary:3000,payments:[]}];promptBox=async()=> '100';fatAskAccount=async()=>null;
    await giveAdvance('e');return {advances:db.employees[0].advances?.length||0,cash:db.cash.length,balance:empOutstandingAdvances(db.employees[0])};
  });expect(state).toEqual({advances:0,cash:0,balance:0});
});
test('cancelling repayment account selection keeps the advance outstanding',async({page})=>{
  await boot(page);const state=await page.evaluate(async()=>{
    db.employees=[{id:'e',name:'موظف',advances:[{id:'a',amount:100}],payments:[]}];promptBox=async()=> '40';fatAskAccount=async()=>null;
    await advRepay('e');return {repayments:db.employees[0].advRepays?.length||0,cash:db.cash.length,balance:empOutstandingAdvances(db.employees[0])};
  });expect(state).toEqual({repayments:0,cash:0,balance:100});
});
test('English advance cash payment posts employee receivable instead of owner equity',async({page})=>{
  await boot(page);const state=await page.evaluate(async()=>{
    db.settings.lang='en';db.employees=[{id:'e',name:'Employee',payments:[]}];promptBox=async()=> '100';fatAskAccount=async()=> 'cash';
    await giveAdvance('e');const ledger=fatBuildJournal('','');return {cash:db.cash.at(-1).amount,lines:ledger.filter(e=>e.lines.some(l=>l.code==='1310'||l.acct===snsAccountLabel('1310'))).flatMap(e=>e.lines).filter(l=>l.code==='1310'||l.acct===snsAccountLabel('1310')).map(l=>[l.debit,l.credit])};
  });expect(state).toEqual({cash:100,lines:[[100,0]]});
});
test('quick advance selects the bank in the same form and repeated submit records once',async({page})=>{
 await boot(page);const state=await page.evaluate(async()=>{
  db.employees=[{id:'e',name:'موظف',payments:[]}];db.banks=[{id:'bank',name:'بنك',opening:1000,openingDate:today()}];let pickers=0;fatAskAccount=async()=>{pickers++;return 'bank';};
  await giveAdvanceQuick();document.getElementById('adv_amt').value='100';document.getElementById('adv_account').value='bank';
  await Promise.all([saveAdvanceQuick(),saveAdvanceQuick()]);return {count:db.employees[0].advances.length,cash:db.cash.length,balance:empOutstandingAdvances(db.employees[0]),bank:bankBalance('bank'),pickers};
 });expect(state).toEqual({count:1,cash:1,balance:100,bank:900,pickers:0});
});
test('role or employee balance changing during account selection prevents stale writes',async({page})=>{
 await boot(page);const state=await page.evaluate(async()=>{
  db.employees=[{id:'e',name:'موظف',payments:[]}];promptBox=async()=> '100';fatAskAccount=async()=>{db.settings.role='cashier';return 'cash';};
  await giveAdvance('e');return {cash:db.cash.length,balance:empOutstandingAdvances(db.employees[0])};
 });expect(state).toEqual({cash:0,balance:0});
});
test('accountant missing server migration cannot create a local financial movement',async({page})=>{
 await boot(page);const state=await page.evaluate(async()=>{
  db.employees=[{id:'e',name:'موظف',payments:[]}];CURRENT_UID='test-user';CURRENT_ORG='test-org';CURRENT_ROLE='accountant';V2_READY=true;db.settings.role='accountant';
  V2_SNAP.employees={e:snapStr(db.employees[0])};promptBox=async()=> '100';sb.rpc=async()=>({data:null,error:{code:'PGRST202'}});fatAskAccount=async()=> 'cash';
  await giveAdvance('e');return {cash:db.cash.length,balance:empOutstandingAdvances(db.employees[0]),message:document.getElementById('toast').textContent};
 });expect(state.cash).toBe(0);expect(state.balance).toBe(0);expect(state.message).toContain('غير متاح على الخادم');
});
test('a monthly rent on the 31st posts once at February end and keeps its calendar anchor',async({page})=>{
 await boot(page);const state=await page.evaluate(()=>{
  let day='2027-02-28';const NativeDate=Date;window.Date=class extends NativeDate{constructor(...args){super(...(args.length?args:[day+'T12:00:00Z']));}static now(){return NativeDate.parse(day+'T12:00:00Z');}};db.recurringExpenses=[{id:'rent',name:'إيجار',freq:'monthly',active:true,lastCreated:'2027-01-31',amount:10,acct:'cash',branch:'main'}];
  const first=recExpProcess(),second=recExpProcess();day='2027-03-31';const march=recExpDue(db.recurringExpenses[0]);
  return {first,second,march,expenses:db.expenses.length,cash:db.cash.length,anchor:db.recurringExpenses[0].anchorDate,cycle:db.recurringExpenses[0].lastScheduledFor};
 });expect(state).toEqual({first:1,second:0,march:true,expenses:1,cash:1,anchor:'2027-01-31',cycle:'2027-02-28'});
});
test('cheque notice appears five days before due, tracking updates do not post money',async({page})=>{
 await boot(page);const state=await page.evaluate(()=>{
  db.recurringExpenses=[{id:'cheque',commitment:true,active:false,status:'open',name:'شيك',kind:'incoming',branch:'main',due:'2026-12-15',notice:5,amount:1000,history:[]}];
  const before=snsCommitmentAlerts('2026-12-09').length,on=snsCommitmentAlerts('2026-12-10').length;
  snsCommitmentUpdateForm('cheque','deposited');const form=document.querySelector('#modal form');snsCommitmentUpdate(form);
  return {before,on,status:db.recurringExpenses[0].status,cash:db.cash.length,expenses:db.expenses.length,history:db.recurringExpenses[0].history.length};
 });expect(state).toEqual({before:0,on:1,status:'deposited',cash:0,expenses:0,history:1});
});
test('manual advances do not auto-fill salary deductions and automatic deductions cannot exceed the remaining debt',async({page})=>{
 await boot(page);const state=await page.evaluate(async()=>{
  db.employees=[{id:'e',name:'موظف',salary:3000,advances:[{id:'a',amount:200,dedType:'none',dedMonths:0}],payments:[],advRepays:[{amount:50}]}];
  promptBox=async()=> '2026-12';await paySalary('e');const manual=Number(document.getElementById('sl_adv').value);
  closeModal();db.employees[0].advances[0].dedType='next';db.employees[0].advances[0].dedMonths=1;await paySalary('e');
  return {manual,automatic:Number(document.getElementById('sl_adv').value),debt:empOutstandingAdvances(db.employees[0])};
 });expect(state).toEqual({manual:0,automatic:150,debt:150});
});
test('due-expense review shows its account and cycle, then posts the displayed expense once',async({page})=>{
 await boot(page);await page.evaluate(()=>{
  db.recurringExpenses=[{id:'rent',name:'إيجار',freq:'monthly',active:true,amount:10,acct:'cash',branch:'main'}];go('expenses');
 });
 await page.locator('#topActions').getByRole('button',{name:'مراجعة المصروفات المستحقة',exact:true}).click();
 await expect(page.locator('#modal')).toContainText('موعد الدورة');await expect(page.locator('#modal')).toContainText('الخزينة');
 await page.locator('#snsPostRecurringDue').click();
 expect(await page.evaluate(()=>({expenses:db.expenses.length,cash:db.cash.length,amount:db.expenses[0].amount,scheduled:db.expenses[0].scheduledFor,audit:db.audit.some(row=>row.action==='تسجيل مصروف دوري')}))).toMatchObject({expenses:1,cash:1,amount:10,audit:true});
 await page.locator('#topActions').getByRole('button',{name:'مراجعة المصروفات المستحقة',exact:true}).click();await expect(page.locator('#snsPostRecurringDue')).toBeDisabled();
});
test('advance instalment preview preserves cents and shows the smaller final instalment',async({page})=>{
 await boot(page);await page.evaluate(()=>{db.employees=[{id:'e',name:'موظف'}];giveAdvanceQuick();});
 await page.locator('#adv_amt').fill('100.01');await page.locator('#adv_ded').selectOption('split3');
 await expect(page.locator('#adv_preview')).toContainText('33.34');await expect(page.locator('#adv_preview')).toContainText('33.33');
 expect(await page.evaluate(()=>db.employees[0].advances?.length||0)).toBe(0);
});
test('audit history retains the first event after exceeding twenty thousand records',async({page})=>{
 await boot(page);const state=await page.evaluate(()=>{
  db.audit=Array.from({length:20000},(_,i)=>({id:'old-'+i,at:new Date().toISOString(),action:'تاريخ محفوظ'}));
  logAudit('حدث جديد','مراجعة');return {count:db.audit.length,first:db.audit[0].id,last:db.audit.at(-1).action};
 });expect(state).toEqual({count:20001,first:'old-0',last:'حدث جديد'});
});
