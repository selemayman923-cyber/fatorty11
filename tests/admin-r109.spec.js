const { test, expect } = require('@playwright/test');
test.use({ serviceWorkers: 'block' });

async function mountAdmin(page, role='admin'){
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.route(/^https?:\/\/(?!localhost[:/])/,route=>route.abort());
  await page.route('**/vendor/supabase.min.js',route=>route.fulfill({
    contentType:'application/javascript',
    body:"window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})}})};"
  }));
  await page.addInitScript(()=>{
    localStorage.setItem('fat_mode','online');
    localStorage.setItem('fat_nav_nudged','1');
  });
  await page.goto('/index.html');
  await expect(page.locator('#landing')).toBeVisible();
  await page.evaluate(role=>{
    hideLanding();hideAuthScreen();migrate();snsSetActivity('other');
    CURRENT_UID='fixture-user';CURRENT_ORG='org-1';
    SNS_BILLING_REVIEWER=role!=='ordinary';IS_ADMIN=role==='admin';
    const daysFromNow=n=>new Date(Date.now()+86400000*n).toISOString();
    window.adminFixtures={
      calls:[],contactsError:false,
      shops:[
        {org_id:'org-1',name:'مؤسسة ألف',plan:'pro',expires_at:daysFromNow(30),status:'active'},
        {org_id:'org-2',name:'مؤسسة باء',plan:'growth',expires_at:daysFromNow(60),status:'suspended'},
        {org_id:'org-3',name:'مؤسسة جيم',plan:null,expires_at:null,status:null},
        {org_id:'org-4',name:'مؤسسة دال',plan:'starter',expires_at:daysFromNow(3),status:'active'},
        {org_id:'org-5',name:'مؤسسة هاء',plan:'starter',expires_at:daysFromNow(-4),status:'active'},
      ],affiliates:[],logError:false,
      log:[{id:2,org_id:'org-1',shop:'مؤسسة ألف',mode:'subtract',days:5,reason:'استرداد جزئي',previous_expiry:daysFromNow(35),new_expiry:daysFromNow(30),status:'active',created_at:daysFromNow(-1)},
        {id:1,org_id:'org-4',shop:'مؤسسة دال',mode:'add',days:30,reason:'هدية',previous_expiry:daysFromNow(-27),new_expiry:daysFromNow(3),status:'active',created_at:daysFromNow(-2)}]
    };
    sb.rpc=async(name,args)=>{
      adminFixtures.calls.push([name,args||{}]);
      if(name==='sns_billing_booking_dashboard')return {data:{metrics:{selected:0,submitted:0,activated:0},pending_count:0,pending:[],limits:[],trials:[]}};
      if(name==='sns_billing_shops')return {data:structuredClone(adminFixtures.shops)};
      if(name==='sns_admin_shop_contacts')return adminFixtures.contactsError
        ?{error:{code:'PGRST202'}}
        :{data:[{org_id:'org-1',owner_email:'owner@example.test'},{org_id:'org-2',owner_email:'second@example.test'}]};
      if(name==='admin_list_affiliates')return {data:structuredClone(adminFixtures.affiliates)};
      if(name==='sns_admin_subscription_days'){
        const shop=adminFixtures.shops.find(row=>row.org_id===args.p_org);
        const now=args.p_preview_at||new Date().toISOString();
        const delta=args.p_mode==='subtract'?-args.p_days:args.p_days;
        const expiry=new Date(Date.parse(args.p_mode==='set'?now:shop.expires_at)+delta*86400000).toISOString();
        const data={previous_expiry:shop.expires_at,status:shop.status,expires_at:expiry,preview_at:now,saved:!!args.p_preview_at};
        if(data.saved)shop.expires_at=expiry;
        return {data};
      }
      if(name==='sns_admin_subscription_log'){
        if(adminFixtures.logError)return {error:{code:'PGRST202'}};
        return {data:adminFixtures.log.filter(row=>!args.p_org||row.org_id===args.p_org)};
      }
      if(name==='sns_billing_stop'){
        adminFixtures.shops.find(shop=>shop.org_id===args.p_org).status=args.p_status;
        return {data:null};
      }
      if(name==='sns_review_transfer')return args.p_amount===1
        ?{error:{message:'SNS_BILLING_AMOUNT_MISMATCH'}}
        :{data:{decision:args.p_decision}};
      if(name==='upsert_affiliate'){
        const affiliate={id:args.p_id||'seller',name:args.p_name,phone:args.p_phone,code:args.p_code,percent:args.p_percent};
        adminFixtures.affiliates=[affiliate];return {data:null};
      }
      if(name==='delete_affiliate'){
        adminFixtures.affiliates=adminFixtures.affiliates.filter(a=>a.id!==args.p_id);
        return {data:null};
      }
      throw new Error('Unexpected RPC '+name);
    };
    if(role==='ordinary')views.admin();
    else go('admin');
  },role);
  return errors;
}


test('the shop list shows the end date and days left, and search and status filters narrow it',async({page})=>{
  const errors=await mountAdmin(page);
  const admin=page.locator('#adminBody');
  await expect(admin.locator('[data-org="org-1"] .sns-admin-left')).toContainText('باقي 30 يوم');
  await expect(admin.locator('[data-org="org-4"] .sns-admin-left')).toHaveClass(/is-soon/);
  await expect(admin.locator('[data-org="org-5"] .sns-admin-left')).toContainText('منتهي من 4 يوم');
  await expect(admin.locator('#snsAdminCount')).toContainText('5');
  await expect(admin.locator('[data-org="org-2"] .sns-admin-left')).toHaveClass(/is-stopped/);
  await page.locator('#snsAdminState').selectOption('soon');
  await expect(admin.locator('tbody tr:visible')).toHaveCount(1);
  await expect(admin.locator('tbody tr:visible')).toContainText('مؤسسة دال');
  await page.locator('#snsAdminState').selectOption('expired');
  await expect(admin.locator('tbody tr:visible')).toContainText('مؤسسة هاء');
  await page.locator('#snsAdminState').selectOption('');
  await page.locator('#snsAdminSearch').fill('OWNER@example');
  await expect(admin.locator('tbody tr:visible')).toHaveCount(1);
  await expect(admin.locator('tbody tr:visible')).toContainText('مؤسسة ألف');
  await expect(admin.locator('#snsAdminCount')).toContainText('1 من 5');
  expect(errors).toEqual([]);
});

test('the duration log lists recent changes across shops, and explains when the server update is missing',async({page})=>{
  const errors=await mountAdmin(page);
  const log=page.locator('#snsAdminLog');
  await expect(log.locator('tbody tr')).toHaveCount(2);
  await expect(log.locator('tbody tr').first()).toContainText('مؤسسة ألف');
  await expect(log.locator('tbody tr').first()).toContainText('−5 يوم');
  await expect(log.locator('tbody tr').first()).toContainText('استرداد جزئي');
  await expect(log.locator('tbody tr').nth(1)).toContainText('+30 يوم');
  await page.evaluate(()=>{adminFixtures.logError=true;views.admin();});
  await expect(page.locator('#snsAdminLog')).toContainText('تحديث قاعدة البيانات r109');
  expect(errors).toEqual([]);
});

test('the days window shows the current end, quick +30 previews at once, saves with a reason and shows this shop history',async({page})=>{
  const errors=await mountAdmin(page);
  await page.locator('[data-org="org-1"]').getByRole('button',{name:'تعديل المدة'}).click();
  const form=page.locator('#snsSubscriptionDays');
  await expect(form.locator('.sns-days-now')).toContainText('باقي 30 يوم');
  await expect(form.getByLabel('عدد الأيام')).toHaveAttribute('max','3650');
  await form.getByRole('button',{name:'+30 يوم'}).click();
  await expect(form.getByLabel('نوع التعديل')).toHaveValue('add');
  await expect(form.getByLabel('عدد الأيام')).toHaveValue('30');
  await expect(form.getByRole('status')).toContainText('باقي 60 يوم');
  await form.getByLabel('سبب التعديل').fill('تجديد يدوي');
  await form.getByRole('button',{name:'حفظ مدة الاشتراك'}).click();
  await expect(form).toBeHidden();
  const saved=await page.evaluate(()=>adminFixtures.calls.filter(([name,args])=>name==='sns_admin_subscription_days'&&args.p_preview_at).map(([,args])=>args));
  expect(saved).toEqual([expect.objectContaining({p_org:'org-1',p_mode:'add',p_days:30,p_reason:'تجديد يدوي'})]);
  await expect(page.locator('#adminBody [data-org="org-1"] .sns-admin-left')).toContainText('باقي 60 يوم');
  await page.locator('[data-org="org-1"]').getByRole('button',{name:'تعديل المدة'}).click();
  await page.locator('#snsSubscriptionDays summary').click();
  await expect(page.locator('#snsSubscriptionDays [data-days-log] tbody tr')).toHaveCount(1);
  await expect(page.locator('#snsSubscriptionDays [data-days-log]')).toContainText('استرداد جزئي');
  expect(await page.evaluate(()=>adminFixtures.calls.filter(([name,args])=>name==='sns_admin_subscription_log'&&args.p_org==='org-1').length)).toBe(1);
  expect(errors).toEqual([]);
});

test('a billing reviewer without admin does not load the duration log',async({page})=>{
  await mountAdmin(page,'reviewer');
  await expect(page.locator('#snsAdminLog')).toHaveCount(0);
  expect(await page.evaluate(()=>adminFixtures.calls.some(([name])=>name==='sns_admin_subscription_log'))).toBe(false);
});

test('an open shop app picks up a new end date when it comes back to the screen, and unlocks',async({page})=>{
  const errors=await mountAdmin(page,'ordinary');
  const r=await page.evaluate(async()=>{
    CURRENT_ORG='org-1';CURRENT_UID='fixture-user';
    let row={plan:'starter',status:'active',expires_at:new Date(Date.now()-86400000).toISOString()};
    sb.from=table=>{const q={select:()=>q,eq:()=>q,maybeSingle:async()=>({data:table==='subscriptions'?{...row}:{max_users:5,max_products:500,max_branches:2}})};return q;};
    await loadSubscription({ensure:false});enforceSubLock();const before=!!document.getElementById('subLock');
    snsStartSubscriptionWatch();
    row={...row,expires_at:new Date(Date.now()+20*86400000).toISOString()};
    document.dispatchEvent(new Event('visibilitychange'));
    await new Promise(r=>setTimeout(r,50));await snsSubscriptionRefreshing;
    return {before,after:!!document.getElementById('subLock'),left:subDaysLeft(),toast:document.getElementById('toast').textContent};});
  expect(r.before).toBe(true);
  expect(r.after).toBe(false);
  expect(r.left).toBe(20);
  expect(r.toast).toContain('اتفعّل');
  expect(errors).toEqual([]);
});

test('on a phone each shop is a card that fits the screen, and filtering still hides cards',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  const errors=await mountAdmin(page);
  const admin=page.locator('#adminBody');
  await expect(admin.locator('.sns-admin-shops thead')).toBeHidden();
  expect(await page.evaluate(()=>{const t=document.querySelector('.sns-admin-shops');return t.scrollWidth-t.parentElement.clientWidth;})).toBeLessThanOrEqual(1);
  await expect(admin.locator('[data-org="org-1"]').getByRole('button',{name:'تعديل المدة'})).toBeVisible();
  await page.locator('#snsAdminState').selectOption('expired');
  await expect(admin.locator('tbody tr:visible')).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('typing the number of days by hand previews on its own and shows the save button (r111)',async({page})=>{
  const errors=await mountAdmin(page);
  await page.locator('#adminBody [data-org="org-1"]').getByRole('button',{name:'تعديل المدة'}).click();
  const form=page.locator('#snsSubscriptionDays');
  const save=form.getByRole('button',{name:'حفظ مدة الاشتراك'});
  await form.getByLabel('عدد الأيام').fill('45');
  await expect(form.getByRole('status')).toContainText('باقي 75 يوم');
  await expect(save).toBeEnabled();
  await form.getByLabel('نوع التعديل').selectOption('subtract');
  await expect(form.getByRole('status')).toContainText('منتهية');
  await expect(save).toBeEnabled();
  await form.getByLabel('عدد الأيام').fill('0');
  await expect(form.getByRole('status')).toContainText('من 1 لـ3650');
  await expect(save).toBeDisabled();
  await form.getByLabel('نوع التعديل').selectOption('add');
  await form.getByLabel('عدد الأيام').fill('12');
  await expect(form.getByRole('status')).toContainText('باقي 42 يوم');
  await form.getByLabel('سبب التعديل').fill('تعويض انقطاع');
  await expect(save).toBeEnabled();
  await save.click();
  await expect(form).toBeHidden();
  const saved=await page.evaluate(()=>adminFixtures.calls.filter(([name,args])=>name==='sns_admin_subscription_days'&&args.p_preview_at).map(([,args])=>args));
  expect(saved).toEqual([expect.objectContaining({p_mode:'add',p_days:12,p_reason:'تعويض انقطاع'})]);
  expect(errors).toEqual([]);
});
