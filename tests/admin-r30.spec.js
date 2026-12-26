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
      ],affiliates:[]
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

test('platform admin sees current owner email, missing email and independently refreshes after an endpoint error',async({page})=>{
  const errors=await mountAdmin(page);
  const admin=page.locator('#adminBody');
  await expect(admin.getByRole('columnheader',{name:'بريد صاحب المنشأة'})).toBeVisible();
  await expect(admin.locator('[data-org="org-1"]')).toContainText('owner@example.test');
  await expect(admin.locator('[data-org="org-3"]')).toContainText('غير مسجّل');
  await expect(admin.locator('[data-org="org-2"]')).toContainText('موقوف');
  await expect(admin).toContainText('موقوفة أو ملغاة 1');
  await page.evaluate(()=>adminFixtures.contactsError=true);
  await page.getByRole('button',{name:'تحديث',exact:true}).click();
  await expect(admin.locator('#snsAdminContactStatus')).toContainText('تعذّر تحميل البريد');
  await expect(admin.getByRole('button',{name:'مراجعة تحويل'})).toHaveCount(3);
  await page.evaluate(()=>adminFixtures.contactsError=false);
  await page.getByRole('button',{name:'تحديث',exact:true}).click();
  await expect(admin.locator('[data-org="org-1"]')).toContainText('owner@example.test');
  expect(errors).toEqual([]);
});

test('billing reviewers retain controls without email, and ordinary accounts receive neither',async({page})=>{
  await mountAdmin(page,'reviewer');
  const admin=page.locator('#adminBody');
  await expect(admin.getByRole('button',{name:'مراجعة تحويل'})).toHaveCount(3);
  await expect(admin.getByRole('columnheader',{name:'بريد صاحب المنشأة'})).toHaveCount(0);
  await expect(admin.getByRole('button',{name:'تعديل المدة'})).toHaveCount(0);
  await expect(page.locator('#affBody')).toHaveCount(0);
  expect(await page.evaluate(()=>adminFixtures.calls.map(([name])=>name))).toEqual(['sns_billing_booking_dashboard','sns_billing_shops']);
  await page.evaluate(()=>{SNS_BILLING_REVIEWER=false;views.admin();});
  await expect(page.locator('#content')).toHaveText('غير مصرّح');
  expect(await page.evaluate(()=>adminFixtures.calls.length)).toBe(2);
});

test('suspend and cancel target the right shop and require confirmation',async({page})=>{
  const errors=await mountAdmin(page);
  const row=page.locator('[data-org="org-1"]');
  await expect(row).toContainText('owner@example.test');
  await row.getByRole('button',{name:'إيقاف',exact:true}).click();
  await page.locator('#dlgNo').click();
  expect(await page.evaluate(()=>adminFixtures.calls.filter(([name])=>name==='sns_billing_stop'))).toHaveLength(0);
  await row.getByRole('button',{name:'إيقاف',exact:true}).click();
  await expect(page.locator('#dlg')).toContainText('تأكيد إيقاف');
  await page.locator('#dlgYes').click();
  await expect(row).toContainText('موقوف');
  await expect(row.getByRole('button',{name:'إيقاف',exact:true})).toHaveCount(0);
  await row.getByRole('button',{name:'إلغاء الاشتراك'}).click();
  await expect(page.locator('#dlg')).toContainText('تأكيد إلغاء');
  await page.locator('#dlgYes').click();
  await expect(row).toContainText('ملغي');
  expect(await page.evaluate(()=>adminFixtures.calls.filter(([name])=>name==='sns_billing_stop').map(([,params])=>params)))
    .toEqual([{p_org:'org-1',p_status:'suspended'},{p_org:'org-1',p_status:'cancelled'}]);
  await expect(page.locator('[data-org="org-2"]')).toContainText('موقوف');
  expect(errors).toEqual([]);
});

test('add, edit and delete affiliate support real labels including quotes and check the commission range',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  const errors=await mountAdmin(page);
  await page.getByRole('button',{name:'مسوّق جديد'}).click();
  const form=page.locator('#snsAffiliateForm');
  const label='شركة "ألف" و\'باء\' & <جيم>';
  await form.locator('#af_name').fill(label);
  await form.locator('#af_code').fill('renewal');
  await form.locator('#af_pct').fill('110');
  await form.getByRole('button',{name:'حفظ'}).click();
  expect(await page.evaluate(()=>adminFixtures.calls.filter(([name])=>name==='upsert_affiliate'))).toHaveLength(0);
  await form.locator('#af_pct').fill('12.5');
  await form.getByRole('button',{name:'حفظ'}).click();
  const row=page.locator('[data-affiliate="seller"]');
  await expect(row).toContainText(label);
  await row.getByRole('button',{name:'تعديل'}).click();
  await expect(form.locator('#af_name')).toHaveValue(label);
  await form.locator('#af_pct').fill('20');
  await form.getByRole('button',{name:'حفظ'}).click();
  await expect(row).toContainText('20%');
  await row.getByRole('button',{name:'حذف'}).click();
  await expect(page.locator('#dlg')).toContainText(label);
  await page.locator('#dlgNo').click();
  await expect(row).toHaveCount(1);
  await row.getByRole('button',{name:'حذف'}).click();
  await page.locator('#dlgYes').click();
  await expect(row).toHaveCount(0);
  expect(await page.evaluate(()=>adminFixtures.calls.filter(([name])=>name==='delete_affiliate'))).toHaveLength(1);
  expect(errors).toEqual([]);
});

test('incorrect amount gets a clear message and reject sends one decision',async({page})=>{
  const errors=await mountAdmin(page,'reviewer');
  await page.locator('[data-org="org-1"]').getByRole('button',{name:'مراجعة تحويل'}).click();
  const form=page.locator('#snsTransferReview');
  await form.locator('[name="reference"]').fill('TEST-0102');
  await form.locator('[name="amount"]').fill('1');
  await form.locator('[name="verified"]').check();
  await form.getByRole('button',{name:'قبول وتفعيل'}).click();
  await expect(form.locator('#snsTransferResult')).toContainText('مش مطابق');
  await form.locator('[name="amount"]').fill('300');
  await form.getByRole('button',{name:'رفض الإثبات'}).click();
  await expect(form.locator('#snsTransferResult')).toContainText('تم تسجيل الرفض');
  expect(await page.evaluate(()=>adminFixtures.calls.filter(([name])=>name==='sns_review_transfer').map(([,args])=>args.p_decision)))
    .toEqual(['accepted','rejected']);
  expect(errors).toEqual([]);
});


test('admin previews subtracting arbitrary days and saves the previewed change with a reason',async({page})=>{
  const errors=await mountAdmin(page);
  await page.locator('[data-org="org-1"]').getByRole('button',{name:'تعديل المدة'}).click();
  const form=page.locator('#snsSubscriptionDays');
  const save=form.getByRole('button',{name:'حفظ مدة الاشتراك'});
  const preview=form.getByRole('button',{name:'معاينة الانتهاء'});
  await expect(save).toBeDisabled();
  await form.getByLabel('نوع التعديل').selectOption('subtract');
  await form.getByLabel('عدد الأيام').fill('7');
  await form.getByLabel('سبب التعديل').fill('تصحيح المدة');
  await preview.click();
  await expect(form.getByRole('status')).toContainText('بعد التعديل');
  await expect(save).toBeEnabled();
  await form.getByLabel('عدد الأيام').fill('8');
  await expect(save).toBeDisabled();
  await preview.click();
  await save.click();
  await expect(form).toBeHidden();
  const requests=await page.evaluate(()=>adminFixtures.calls.filter(([name])=>name==='sns_admin_subscription_days').map(([,args])=>args));
  // r111: المعاينة بتشتغل لوحدها كمان بعد الكتابة، فعدد المعاينات ممكن يزيد؛ المهم إن الحفظ واحد بس وعلى آخر قيمة
  const saves=requests.filter(r=>r.p_preview_at);
  expect(saves).toHaveLength(1);
  expect(saves[0]).toMatchObject({p_org:'org-1',p_mode:'subtract',p_days:8,p_reason:'تصحيح المدة',p_expected_status:'active'});
  expect(saves[0].p_preview_at).toEqual(expect.any(String));
  expect(requests.filter(r=>!r.p_preview_at).every(r=>[7,8].includes(r.p_days))).toBe(true);
  expect(errors).toEqual([]);
});
