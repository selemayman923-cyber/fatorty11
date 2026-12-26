const { test, expect } = require('@playwright/test');

test.use({ serviceWorkers: 'block' });

async function openShop(page) {
  const errors=[];
  page.on('pageerror', error=>errors.push(error.message));
  await page.route(/^https?:\/\/(?!localhost[:/])/, route=>route.abort());
  await page.addInitScript(()=>{
    localStorage.setItem('fat_mode','online');
    localStorage.setItem('fat_nav_nudged','1');
  });
  await page.route('**/vendor/supabase.min.js',route=>route.fulfill({
    contentType:'application/javascript',
    body:"window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})}})};"
  }));
  await page.goto('/index.html');
  await expect(page.locator('#landing')).toBeVisible();
  await page.evaluate(()=>{
    hideLanding();hideAuthScreen();migrate();snsSetActivity('upholstery');
    Object.assign(db.settings,{company:'تجربة القماش',role:'manager',cashierMustShift:false,termsAccepted:true,_guideShown:true,activeBranch:'main'});
    db.branches=[{id:'main',name:'المخزن الرئيسي'},{id:'east',name:'مخزن الشرق'}];
    SUB={plan:'pro',status:'active'};db.products=[];_rebuildProdIdx();go('products');
  });
  return errors;
}

test('existing accessories can be moved once while keeping quantities, parties and accounting history',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{
    db.settings.upholsteryCategories19=true;
    db.settings.hiddenActivityCategories={upholstery:['مخدات']};
    db.products=[
      {id:'old',name:'مسمار تجريبي',cat:'الاكسسوارات',qty:12,bq:{main:6,east:6},unit:'قطعة',cost:5},
      {id:'other',name:'لاصق تجريبي',cat:'مستلزمات تنجيد',qty:6,bq:{main:6},unit:'قطعة',cost:10}
    ];
    db.customers=[{id:'old-c',name:'عميل',balance:140}];
    db.suppliers=[{id:'old-s',name:'مورد',balance:180}];
    db.partyBalanceHistory=[{id:'history',kind:'customers',date:today(),ref:'OPEN-01',changes:[]}];
    window.before=JSON.stringify([db.stockMoves,db.sales,db.purchases,db.partyBalanceHistory,db.customers,db.suppliers]);
    window.confirmBox=async()=>true;
    views.products();
  });
  await page.getByRole('button',{name:'التصنيفات',exact:false}).click();
  await page.getByRole('button',{name:'نقل الإكسسوارات الحالية إلى مستلزمات التنجيد'}).click();
  await expect(page.locator('#modal')).toContainText('معاينة ترتيب التصنيفات');
  await expect(page.locator('#modal tbody')).toContainText('الاكسسوارات');
  expect(await page.evaluate(()=>db.products[0].cat)).toBe('الاكسسوارات');
  await page.getByRole('button',{name:'اعتمد ترتيب التصنيفات'}).click();
  expect(await page.evaluate(()=>({
    list:db.products.map(p=>[p.cat,p.qty,p.bq]),
    access:getAllCats().includes('إكسسوارات'),
    hidden:db.settings.hiddenActivityCategories.upholstery,
    unchanged:before===JSON.stringify([db.stockMoves,db.sales,db.purchases,db.partyBalanceHistory,db.customers,db.suppliers]),
    repeat:snsUpholsteryCategoryCleanupCount(),
  }))).toEqual({list:[['مستلزمات تنجيد',12,{main:6,east:6}],['مستلزمات تنجيد',6,{main:6}]],access:true,hidden:['مخدات'],unchanged:true,repeat:0});
  expect(errors).toEqual([]);
});

test('mobile saves five color cartons with distinct inventory, then transfers and sells boxes by carton',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  const errors=await openShop(page);
  await page.evaluate(()=>{
    db.products.push({id:'keep',name:'صنف سابق',qty:0,cat:'أقمشة',trackSerial:true,buyUnit:'جملة',unitFactor:2});
    _rebuildProdIdx();views.products();
  });
  await page.getByRole('button',{name:'صنف جديد'}).click();
  await expect(page.locator('#f_cat')).toBeVisible();
  await page.locator('#f_name').fill('مسمار تجريبي');
  await page.getByRole('button',{name:'حفظ',exact:true}).click();
  await expect(page.locator('#f_cat')).toBeFocused();
  await expect(page.locator('#f_name')).toHaveValue('مسمار تجريبي');
  expect(await page.evaluate(()=>db.products.map(p=>[p.id,p.trackSerial,p.buyUnit,p.unitFactor])))
    .toEqual([['keep',true,'جملة',2]]);
  await page.evaluate(()=>{closeModal();db.products=[];_rebuildProdIdx();views.products();});
  for (const [i,color] of ['أحمر','أزرق','أبيض','أخضر','أسود'].entries()) {
    await page.getByRole('button',{name:'كراتين الألوان',exact:true}).click();
    await page.getByRole('button',{name:'إضافة كرتونة بلون'}).click();
    await expect(page.locator('#f_cat')).toHaveValue('إكسسوارات');
    for(const [field,value] of Object.entries({f_name:'شرائط تنجيد',f_carton_code:'BOX-'+(i+1),f_carton_color:color,
      f_carton_contents:'شريط 25 مم',f_boxesPerCarton:'12',f_qty:'12',f_cost:'5',f_price:'10'})){
      await page.locator('#'+field).fill(value);
    }
    await page.getByRole('button',{name:'حفظ',exact:true}).click();
    await expect(page.locator('#modalBg')).not.toHaveClass(/open/);
  }
  await page.getByRole('button',{name:'كراتين الألوان',exact:true}).click();
  await expect(page.locator('#modal')).toContainText('مخزن الشرق');
  await expect(page.locator('#modal')).toContainText('BOX-5');
  await expect(page.locator('#modal')).toContainText('شريط 25 مم');
  await page.evaluate(()=>{
    closeModal();fatTransferModal();
    const red=db.products.find(p=>p.cartonIdentity.color==='أحمر');
    window._tfRows=[{pid:red.id,qty:4}];fatTfConfirm();
  });
  expect(await page.evaluate(()=>db.products[0].bq)).toEqual({main:8,east:4});
  await page.evaluate(()=>{closeModal();go('pos');posTap(db.products[0].id);});
  await page.locator('#pickQty').fill('3');
  await expect(page.locator('#pickInfo')).toContainText('5 علبة');
  await page.locator('#snsPickerConfirm').click();
  expect(await page.evaluate(()=>({name:lineName(cart[0]),quantity:cart[0].qty,balance:fatBQOf(db.products[0],'main')})))
    .toMatchObject({name:expect.stringContaining('BOX-1'),quantity:3,balance:8});
  await page.evaluate(async()=>await posCheckout());
  expect(await page.evaluate(()=>{
    const invoice=db.sales.at(-1);
    const x=invoice.posting.lines;
    return {qty:db.products.map(p=>p.qty),red:db.products[0].bq,paid:invoice.paidAmount,cost:invoice.cost,
      balanced:r2(x.reduce((n,l)=>n+l.debit-l.credit,0)),name:invoice.items[0].name};
  })).toMatchObject({qty:[9,12,12,12,12],red:{main:5,east:4},paid:30,cost:15,balanced:0,name:expect.stringContaining('BOX-1')});
  const redId=await page.evaluate(()=>{closeModal();go('products');stockCountForm();window.confirmBox=async()=>true;return db.products[0].id;});
  await page.locator('#cnt_'+redId).fill('4.5');
  await page.evaluate(async()=>await applyStockCount());
  expect(await page.evaluate(()=>db.products[0].qty)).toBe(9);
  await page.locator('#cnt_'+redId).fill('4');
  await page.evaluate(async()=>await applyStockCount());
  expect(await page.evaluate(()=>{
    const count=db.stockTakes.at(-1);
    const ledger=fatBuildJournal(count.date,count.date);
    return {stock:db.products[0].bq,branch:count.branch,diff:count.items[0].diff,
      countCredit:ledger.flatMap(x=>x.lines).some(l=>l.acct===snsAccountLabel('1400')&&l.credit===5),
      balanced:fatTrialBalance(count.date,count.date).balanced};
  })).toEqual({stock:{main:4,east:4},branch:'main',diff:-1,countCredit:true,balanced:true});
  expect(errors).toEqual([]);
});

test('legacy foam can be enabled from POS and the sales invoice posts dimensions, discount and piece cost',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{
    db.products.push({id:'old-foam',name:'لوح إسفنج',cat:'الإسفنج',unit:'لوح',qty:4,bq:{main:3,east:1},price:200,cost:100});
    _rebuildProdIdx();go('pos');posTap('old-foam');
  });
  await page.getByRole('button',{name:'إعداد سعر المتر المكعب'}).click();
  await expect(page.locator('#up_pieceVolumeRate')).toBeFocused();
  await page.locator('#up_pieceVolumeRate').fill('6000');
  await page.getByRole('button',{name:'حفظ',exact:true}).click();
  expect(await page.evaluate(()=>db.products[0].qty)).toBe(4);
  await page.evaluate(()=>{go('sales');invoiceForm('sale');setLineProduct(0,'old-foam');});
  await page.getByRole('button',{name:'المقاس والخصم',exact:true}).click();
  await page.locator('#up_pick_width').fill('120');
  await page.locator('#up_pick_length').fill('200');
  await page.locator('#up_pick_height').fill('18');
  await page.locator('#up_pick_discount').fill('10');
  await expect(page.locator('#up_pick_info')).toContainText('2,332.80');
  await page.locator('#up_pick_add').click();
  await page.locator('#inv_vat').fill('0');
  await page.evaluate(()=>saveInvoice());
  expect(await page.evaluate(()=>{
    const s=db.sales.at(-1);
    return {total:s.total,cost:s.cost,quantity:s.items[0].qty,rate:s.items[0].measure.rate,
      discount:s.items[0].lineDiscPct,available:db.products[0].bq,
      cash:db.cash.filter(m=>m.ref===s.id).reduce((sum,m)=>sum+m.amount,0),
      ledger:fatTrialBalance(s.date,s.date).balanced,
      margin:r2(s.profit)};
  })).toEqual({total:2332.8,cost:100,quantity:1,rate:6000,discount:10,available:{main:2,east:1},cash:2332.8,ledger:true,margin:2232.8});
  expect(errors).toEqual([]);
});

test('existing carton stock splits into colors without increasing quantity, inventory value or the journal',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{
    db.products=[{id:'pool',name:'شريط تنجيد',cat:'مستلزمات تنجيد',boxStock:true,packSize:12,unit:'علبة',cost:5,price:10,qty:60,bq:{main:48,east:12}}];
    _rebuildProdIdx();window.confirmBox=async()=>true;views.products();
    window.journalBefore=JSON.stringify(fatBuildJournal(today(),today()));
  });
  await page.getByRole('button',{name:'كراتين الألوان',exact:true}).click();
  await page.getByRole('button',{name:'توزيع رصيد موجود على ألوان'}).click();
  await page.locator('[data-carton-code]').fill('POOL-RED');
  await page.locator('[data-carton-color]').fill('أحمر');
  await page.locator('[data-carton-qty]').fill('49');
  await page.getByRole('button',{name:'مراجعة واعتماد التوزيع'}).click();
  expect(await page.evaluate(()=>db.products.length)).toBe(1);
  await page.locator('[data-carton-qty]').fill('12');
  await page.getByRole('button',{name:'إضافة لون',exact:true}).click();
  await page.locator('[data-carton-code]').last().fill('POOL-BLUE');
  await page.locator('[data-carton-color]').last().fill('أزرق');
  await page.locator('[data-carton-qty]').last().fill('12');
  await page.getByRole('button',{name:'مراجعة واعتماد التوزيع'}).click();
  await expect(page.locator('#modal')).toContainText('POOL-BLUE');
  expect(await page.evaluate(()=>({
    products:db.products.map(p=>({stock:p.bq,qty:p.qty})),
    totalValue:db.products.reduce((sum,p)=>sum+p.qty*p.cost,0),
    journalUnchanged:window.journalBefore===JSON.stringify(fatBuildJournal(today(),today())),
    movements:db.stockMoves.map(m=>m.delta)
  }))).toEqual({products:[{stock:{main:24,east:12},qty:36},{stock:{main:12},qty:12},{stock:{main:12},qty:12}],
    totalValue:300,journalUnchanged:true,movements:[-24,12,12]});
  expect(errors).toEqual([]);
});

test('foam scale pricing records the actual weight while deducting whole pieces',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{
    db.settings.posVat=false;
    db.products=[{id:'measured',name:'إسفنج بيع بالميزان',qty:8,bq:{main:5,east:3},price:150,cost:100,
      upholstery:{kind:'foamPiece',volumeRate:8000,pieceKgPrice:50}}];
    _rebuildProdIdx();go('pos');posTap('measured');
  });
  await page.locator('#up_pick_mode').selectOption('weighed_piece');
  await page.locator('#up_pick_count').fill('2');
  await page.locator('#up_pick_amount').fill('7.5');
  await page.locator('#up_pick_discount').fill('10');
  await expect(page.locator('#up_pick_info')).toContainText('337.50');
  await expect(page.locator('#up_pick_info')).toContainText('7.5 كجم');
  await expect(page.locator('#up_pick_info')).toContainText('37.50');
  await page.locator('#up_pick_add').click();
  await page.evaluate(async()=>posCheckout());
  const posted=await page.evaluate(()=>{
    const sale=db.sales.at(-1);
    return {total:sale.total,cost:sale.cost,qty:sale.items[0].qty,weight:sale.items[0].measure.amount,
      balance:db.products[0].bq,trial:fatTrialBalance(sale.date,sale.date).balanced};
  });
  expect(posted).toEqual({total:337.5,cost:200,qty:2,weight:7.5,balance:{main:3,east:3},trial:true});
  await page.evaluate(()=>viewInvoice('sale',db.sales.at(-1).id));
  await expect(page.locator('#printArea')).toContainText('خصم الصنف 10%');
  await expect(page.locator('#printArea')).toContainText('7.5 كجم');
  await page.evaluate(()=>returnForm('sale',db.sales.at(-1).id));
  await page.evaluate(()=>{retLines[0].ret=1;saveReturn();});
  await expect(page.locator('#toast')).toContainText('يُرتجع بالكامل');
  await page.getByRole('checkbox',{name:'البند بالكامل',exact:true}).check();
  await page.evaluate(()=>saveReturn());
  expect(await page.evaluate(()=>[db.returns.at(-1).total,db.products[0].bq.main,db.products[0].bq.east]))
    .toEqual([337.5,5,3]);
  expect(errors).toEqual([]);
});

test('fixed piece and fabric discount previews use the sale unit and reject fractional pieces',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{
    db.products=[
      {id:'one',name:'قطعة إسفنج',qty:4,bq:{main:4},price:150,cost:60,upholstery:{kind:'foamPiece'}},
      {id:'roll',name:'توب',qty:8,bq:{main:8},price:100,cost:50,upholstery:{kind:'fabric',roll:'R-5',color:'أزرق'}}
    ];
    _rebuildProdIdx();go('pos');posTap('one');
  });
  await expect(page.locator('#up_pick_mode')).toHaveValue('fixed_piece');
  await page.locator('#up_pick_count').fill('1.5');
  await expect(page.locator('#up_pick_add')).toBeDisabled();
  await page.locator('#up_pick_count').fill('2');
  await page.locator('#up_pick_discount').fill('10');
  await expect(page.locator('#up_pick_info')).toContainText('270.00');
  await page.locator('#up_pick_add').click();
  await page.evaluate(()=>posTap('roll'));
  await page.locator('#up_pick_amount').fill('2.5');
  await page.locator('#up_pick_discount').fill('10');
  await expect(page.locator('#up_pick_info')).toContainText('225.00');
  await page.locator('#up_pick_add').click();
  expect(await page.evaluate(()=>cart.map(row=>[row.qty,row.lineDiscPct,lineUnit(row)]))).toEqual([[2,10,135],[2.5,10,90]]);
  expect(errors).toEqual([]);
});

test('fabric sells in centimetres, equal cuts and the full branch roll with stock checks',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{
    db.products=[{id:'blue-roll',name:'قماش أزرق',qty:12,bq:{main:8,east:4},price:100,cost:40,
      upholstery:{kind:'fabric',roll:'R35',color:'أزرق'}}];
    _rebuildProdIdx();go('pos');posTap('blue-roll');
  });
  const mode=page.locator('#up_pick_mode'), amount=page.locator('#up_pick_amount');
  await mode.selectOption('fabric_cm');
  await amount.fill('150');
  await expect(page.locator('#up_pick_info')).toContainText('150.00');
  await mode.selectOption('fabric_cuts');
  await amount.fill('60');
  await page.locator('#up_pick_count').fill('4');
  await expect(page.locator('#up_pick_info')).toContainText('240.00');
  await page.locator('#up_pick_add').click();
  await page.evaluate(()=>posTap('blue-roll'));
  await mode.selectOption('fabric_roll');
  await expect(page.locator('#up_pick_add')).toBeDisabled();
  await page.evaluate(()=>{closeModal();cart=[];posTap('blue-roll');});
  await mode.selectOption('fabric_roll');
  await expect(page.locator('#up_pick_info')).toContainText('800.00');
  await page.locator('#up_pick_add').click();
  await page.evaluate(()=>{const p=findProduct('blue-roll');p.qty+=1;p.bq.main+=1;});
  expect(await page.evaluate(()=>upholsteryStockCheck(cart,true))).toBe(false);
  await page.evaluate(()=>upholsteryPicker(findProduct('blue-roll'),cart[0].lid));
  await expect(page.locator('#up_pick_info')).toContainText('900.00');
  await page.locator('#up_pick_add').click();
  await page.evaluate(()=>posCheckout());
  expect(await page.evaluate(()=>({sale:db.sales.at(-1)?.total,balance:db.products[0].bq})))
    .toEqual({sale:900,balance:{main:0,east:4}});
  expect(errors).toEqual([]);
});

test('foam geometric sales use actual piece volume for pricing and count for stock',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{
    db.products=[{id:'foam-shape',name:'إسفنج أشكال',qty:6,bq:{main:5,east:1},cost:80,
      upholstery:{kind:'foamPiece',volumeRate:10000}}];
    _rebuildProdIdx();go('pos');posTap('foam-shape');
  });
  const shape=page.locator('#up_pick_shape');
  await shape.selectOption('round');
  await page.locator('#up_pick_width').fill('60');
  await page.locator('#up_pick_height').fill('10');
  await page.locator('#up_pick_count').fill('2');
  await page.locator('#up_pick_discount').fill('10');
  await expect(page.locator('#up_pick_length')).toBeHidden();
  await expect(page.locator('#up_pick_info')).toContainText('508.94');
  await shape.selectOption('wedge');
  await page.locator('#up_pick_length').fill('100');
  await page.locator('#up_pick_low_height').fill('20');
  await expect(page.locator('#up_pick_add')).toBeDisabled();
  await page.locator('#up_pick_low_height').fill('5');
  await expect(page.locator('#up_pick_info')).toContainText('810.00');
  await shape.selectOption('semicircle');
  await expect(page.locator('#up_pick_info')).toContainText('254.47');
  await shape.selectOption('triangle');
  await expect(page.locator('#up_pick_info')).toContainText('540.00');
  await page.locator('#up_pick_add').click();
  await page.evaluate(()=>posCheckout());
  expect(await page.evaluate(()=>{
    const sale=db.sales.at(-1);
    return [sale.total,sale.items[0].measure.shape,sale.items[0].qty,db.products[0].bq,snsCutSaleItems(sale).length];
  })).toEqual([540,'triangle',2,{main:3,east:1},1]);
  expect(errors).toEqual([]);
});

test('pillows can sell at a configured fixed piece rate without dimensions',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{
    db.products=[{id:'pillow',name:'مخدة جاهزة',qty:5,bq:{main:5},price:200,cost:120,
      upholstery:{kind:'pillow',priceBasis:'unit'}}];
    _rebuildProdIdx();go('pos');posTap('pillow');
  });
  await expect(page.locator('#up_pick_mode')).toHaveValue('fixed_piece');
  await expect(page.locator('#up_pick_size_box')).toBeHidden();
  await page.locator('#up_pick_count').fill('2');
  await expect(page.locator('#up_pick_info')).toContainText('400.00');
  await page.locator('#up_pick_add').click();
  await page.evaluate(()=>posCheckout());
  expect(await page.evaluate(()=>[db.sales.at(-1).total,db.products[0].qty])).toEqual([400,3]);
  expect(errors).toEqual([]);
});

test('cut increments warn at the counter and a returned cut stays separate from the roll',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{
    db.products=[{id:'cut-roll',name:'توب للقص',qty:3,bq:{main:3},price:100,cost:40,
      upholstery:{kind:'fabric',roll:'CUT-R35',minCutCm:50,cutStepCm:25,remnantAt:0.6}}];
    _rebuildProdIdx();go('pos');posTap('cut-roll');
  });
  await page.locator('#up_pick_mode').selectOption('fabric_cuts');
  await page.locator('#up_pick_count').fill('2');
  await page.locator('#up_pick_amount').fill('30');
  await expect(page.locator('#up_pick_info')).toContainText('أقل طول للقصّة');
  await page.locator('#up_pick_amount').fill('60');
  await expect(page.locator('#up_pick_info')).toContainText('مضاعفات');
  await page.locator('#up_pick_amount').fill('125');
  await expect(page.locator('#up_pick_full_roll')).toBeVisible();
  await page.locator('#up_pick_full_roll').click();
  await expect(page.locator('#up_pick_mode')).toHaveValue('fabric_roll');
  await page.locator('#up_pick_mode').selectOption('fabric_cuts');
  await page.locator('#up_pick_amount').fill('75');
  await page.locator('#up_pick_add').click();
  await page.evaluate(()=>posCheckout());
  await page.evaluate(()=>returnForm('sale',db.sales.at(-1).id));
  await page.evaluate(()=>{retLines[0].ret=0.5;saveReturn();});
  await expect(page.locator('#toast')).toContainText('عددًا كاملًا');
  await page.evaluate(()=>{retLines[0].ret=0.75;saveReturn();});
  expect(await page.evaluate(()=>{
    const receipt=db.returns.at(-1);
    const cut=findProduct(receipt.items[0].remnantIds[0]);
    return {refund:receipt.total,original:findProduct('cut-roll').bq.main,received:cut.bq.main,
      cost:cut.cost,balanced:fatTrialBalance(receipt.date,receipt.date).balanced};
  })).toEqual({refund:75,original:1.5,received:0.75,cost:40,balanced:true});
  expect(errors).toEqual([]);
});

test('fabric finder requires one continuous roll and prefills the selected cuts',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{
    db.products=[
      {id:'short',name:'قطن أزرق',qty:3,bq:{main:1.5,east:1.5},price:100,upholstery:{kind:'fabric',roll:'SHORT',color:'أزرق'}},
      {id:'fit',name:'قطن أزرق مناسب',qty:3,bq:{main:3},price:100,location:'رف 12',upholstery:{kind:'fabric',roll:'FIT',color:'أزرق'}},
      {id:'remote',name:'قطن أزرق فرع تاني',qty:4,bq:{east:4},price:100,upholstery:{kind:'fabric',roll:'REMOTE',color:'أزرق'}}
    ];
    _rebuildProdIdx();go('pos');
  });
  await page.getByRole('button',{name:'اختار أنسب توب',exact:true}).click();
  await expect(page.locator('#modal [name=query]')).toBeFocused();
  await page.locator('#modal [name=query]').fill('قطن أزرق');
  await page.locator('#modal [name=length]').fill('60');
  await page.locator('#modal [name=count]').fill('4');
  await page.getByRole('button',{name:'عرض الأتواب المناسبة'}).click();
  const results=page.locator('#snsFabricMatches');
  await expect(results).not.toContainText('SHORT');
  await expect(results.locator('li').first()).toContainText('رف 12');
  await expect(results).toContainText('0.6');
  await results.getByRole('button',{name:'اختار التوب'}).click();
  await expect(page.locator('#up_pick_amount')).toHaveValue('60');
  await expect(page.locator('#up_pick_count')).toHaveValue('4');
  await page.locator('#up_pick_add').click();
  expect(await page.evaluate(()=>cart.map(({pid,qty})=>[pid,qty]))).toEqual([['fit',2.4]]);
  expect(errors).toEqual([]);
});

test('a saved measurement reuses dimensions and calculates at the current product price',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{
    db.products=[{id:'bed',name:'مرتبة اختبار',qty:6,bq:{main:6},price:100,upholstery:{kind:'mattress',priceBasis:'area'}}];
    _rebuildProdIdx();go('pos');posTap('bed');
  });
  await page.locator('#up_pick_width').fill('120');
  await page.locator('#up_pick_length').fill('200');
  await page.getByRole('button',{name:'احفظ المقاس الحالي'}).click();
  await page.locator('#dlgInput').fill('مرتبة مزدوجة');
  await page.locator('#dlgYes').click();
  await expect(page.locator('#up_pick_preset option')).toHaveCount(2);
  await page.evaluate(()=>{closeModal();findProduct('bed').price=200;posTap('bed');});
  await page.locator('#up_pick_preset').selectOption({label:'مرتبة مزدوجة'});
  await expect(page.locator('#up_pick_info')).toContainText('480.00');
  expect(await page.evaluate(()=>[cart.length,db.stockMoves.length])).toEqual([0,0]);
  expect(errors).toEqual([]);
});

test('foam board preview separates straight-cut kerf and remainders without changing stock',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{
    db.products=[
      {id:'raw',name:'لوح',qty:2,bq:{main:2},cost:100,upholstery:{kind:'foam',density:25}},
      {id:'ready',name:'قطعة',qty:0,bq:{main:0},upholstery:{kind:'foamPiece',volumeRate:1000}}
    ];
    _rebuildProdIdx();snsOpenFoamCut();
  });
  await page.locator('#snsFoamBoard summary').first().click();
  for(const [name,value] of Object.entries({board_width:'100',board_length:'200',board_height:'10',board_kerf:'2',width:'50',length:'100',height:'10',count:'4'}))
    await page.locator('#modal [name='+name+']').fill(value);
  await page.getByRole('button',{name:'احسب توزيع القصّات'}).click();
  await expect(page.locator('[data-board-result]')).toContainText('قصّات لم تدخل');
  const proof=await page.evaluate(()=>{
    const plan=snsPlanFoamBoard({width:100,length:200,height:10,kerf:0.2},[{width:50,length:100,height:10,count:4}]);
    const rects=[...plan.placed,...plan.free];
    const overlap=rects.some((a,i)=>rects.slice(i+1).some(b=>a.x+1e-8<b.x+b.width&&b.x+1e-8<a.x+a.width&&a.y+1e-8<b.y+b.length&&b.y+1e-8<a.y+a.length));
    return [+(plan.used+plan.remaining+plan.kerfLoss).toFixed(6),plan.kerfLoss>0,overlap,db.stockMoves.length,db.products[0].qty];
  });
  expect(proof).toEqual([0.2,true,false,0,2]);
  await page.getByText('قارن بلوح تاني (اختياري)',{exact:true}).click();
  await page.locator('[name=board_alt_width]').fill('105');
  await page.locator('[name=board_alt_length]').fill('205');
  await expect(page.locator('[data-board-result]')).toBeEmpty();
  await page.getByRole('button',{name:'احسب توزيع القصّات'}).click();
  await expect(page.locator('[data-board-result]')).toContainText('اللوح المقترح 105 × 205 × 10');
  await expect(page.locator('[data-board-result]')).toContainText('كل القصّات دخلت في اللوح');
  await expect(page.locator('#modal [name=volume]')).toHaveValue('');
  await page.getByRole('button',{name:/استخدم حجم اللوح كاملًا/}).click();
  await expect(page.locator('#modal [name=volume]')).toHaveValue('0.21525');
  expect(await page.evaluate(()=>db.stockMoves.length)).toBe(0);
  expect(errors).toEqual([]);
});

test('offcut label uses the same scannable fallback code and shows storage and dimensions',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{
    db.products=[{id:'offcut-36',name:'باقي إسفنج للطباعة',location:'رف ب3',qty:2,bq:{main:2},
      upholstery:{kind:'foamPiece',volumeRate:5200},foamOffcut:{width:40,length:65,height:10,density:25}}];
    _rebuildProdIdx();
  });
  const popup=page.waitForEvent('popup');
  await page.evaluate(()=>printBarcode('offcut-36'));
  const label=await popup;
  await expect(label.locator('.lbl')).toContainText('40 × 65 × 10');
  await expect(label.locator('.lbl')).toContainText('رف ب3');
  await expect(label.locator('.lbl svg text')).toHaveText('offcut-36');
  expect(await page.evaluate(()=>snsPosProductCodes(findProduct('offcut-36')).includes('offcut-36'))).toBe(true);
  expect(errors).toEqual([]);
});

test('board formats follow the selected raw foam and restore dimensions without posting stock',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{
    db.products=[
      {id:'raw-A',name:'خامة أولى',qty:2,bq:{main:2},cost:100,upholstery:{kind:'foam',density:25}},
      {id:'raw-B',name:'خامة ثانية',qty:2,bq:{main:2},cost:110,upholstery:{kind:'foam',density:30}},
      {id:'out',name:'باقي',qty:0,upholstery:{kind:'foamPiece',volumeRate:1000}}
    ];
    _rebuildProdIdx();snsOpenFoamCut();
  });
  await page.locator('#snsFoamBoard summary').first().click();
  for(const [key,value] of Object.entries({width:'100',length:'200',height:'10',kerf:'2'}))
    await page.locator('[name=board_'+key+']').fill(value);
  await page.getByRole('button',{name:'احفظ مقاس اللوح',exact:true}).click();
  await page.locator('#dlgInput').fill('لوح المورد');
  await page.locator('#dlgYes').click();
  await expect(page.locator('[name=board_format] option')).toHaveCount(2);
  await page.locator('#modal [name=source]').selectOption('raw-B');
  await expect(page.locator('[name=board_format] option')).toHaveCount(1);
  await page.locator('[name=board_width]').fill('120');
  await page.locator('#modal [name=source]').selectOption('raw-A');
  await page.locator('[name=board_format]').selectOption('0');
  await expect(page.locator('[name=board_width]')).toHaveValue('100');
  await expect(page.locator('[name=board_kerf]')).toHaveValue('2');
  expect(await page.evaluate(()=>[db.stockMoves.length,db.products[0].qty,db.products[0].foamBoardFormats[0].name]))
    .toEqual([0,2,'لوح المورد']);
  expect(errors).toEqual([]);
});

test('cut queue filters overdue and ready work and copies a customer message without sending',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{
    const yesterday=addDays(today(),-1),tomorrow=addDays(today(),1);
    db.sales=[{id:'sale-a'},{id:'sale-b'},{id:'sale-c'}];
    db.serviceOrders=[
      {id:'job-a',invoiceId:'sale-a',type:'upholsteryCut',branch:'main',invoiceNo:'A-100',status:'working',due:yesterday,customer:'عميل أول',items:[{material:'FOAM-1',prepared:true}],history:[]},
      {id:'job-b',invoiceId:'sale-b',type:'upholsteryCut',branch:'east',invoiceNo:'A-200',status:'ready',due:tomorrow,customer:'عميل ثاني',items:[{material:'FOAM-2'}],history:[]},
      {id:'job-c',invoiceId:'sale-c',type:'upholsteryCut',branch:'main',invoiceNo:'A-300',status:'received',due:today(),customer:'عميل ثالث',items:[{material:'FOAM-3'}],history:[]}
    ];
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{window.savedReadyMessage=value;}}});
    go('cutJobs');
  });
  const rows=page.locator('#snsCutQueueRows');
  await page.getByRole('button',{name:'متأخرة 1'}).click();
  await expect(rows).toContainText('A-100');
  await expect(rows).toContainText('1/1');
  await expect(rows).not.toContainText('A-200');
  await page.getByRole('button',{name:'مواعيد النهارده 1'}).click();
  await expect(rows).toContainText('A-300');
  await page.getByRole('button',{name:'جاهز للتسليم 1'}).click();
  await page.locator('#snsCutQueueSearch').fill('foam-2');
  await expect(rows).toContainText('A-200');
  await rows.getByRole('button',{name:'فتح',exact:true}).click();
  await page.getByRole('button',{name:'نسخ رسالة للعميل'}).click();
  expect(await page.evaluate(()=>window.savedReadyMessage)).toContain('A-200');
  expect(await page.evaluate(()=>db.stockMoves.length)).toBe(0);
  expect(errors).toEqual([]);
});

test('POS finds usable offcuts without changing the cart and deducts the selected pieces and no raw foam',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  const errors=await openShop(page);
  await page.evaluate(()=>{
    const piece={width:100,length:120,height:10,density:25};
    const offcut={upholstery:{kind:'foamPiece',volumeRate:10000},foamOffcut:piece,cost:45};
    db.products=[
      {id:'raw',name:'خامة أصلية',qty:4,bq:{main:4},price:8000,cost:3000,upholstery:{kind:'foam',density:25}},
      {...offcut,id:'exact',name:'باقي مطابق',location:'رف 12',qty:4,bq:{main:2,east:2},foamCutSource:'raw'},
      {...offcut,id:'other',name:'خامة غير مطابقة',qty:4,bq:{main:4},foamCutSource:'different-source'},
      {...offcut,id:'legacy',name:'باقي قديم',qty:3,bq:{main:3},foamOffcut:{...piece,width:150}},
      {...offcut,id:'low',name:'رصيد غير كافي',qty:1,bq:{main:1},foamCutSource:'raw'},
      {...offcut,id:'thin',name:'سُمك مختلف',qty:3,bq:{main:3},foamOffcut:{...piece,height:9}}
    ];
    _rebuildProdIdx();go('pos');posTap('raw');
  });
  await page.locator('#up_pick_mode').selectOption('piece');
  await page.locator('#up_pick_length_unit').selectOption('cm');
  for(const [name,value] of Object.entries({width:'120',length:'100',height:'10',count:'2',discount:'10'}))
    await page.locator('#up_pick_'+name).fill(value);
  const search=page.getByRole('button',{name:'دور على باقي إسفنج بنفس المقاس'});
  await search.click();
  const results=page.locator('#snsSaleOffcutMatches');
  await expect(results).toContainText('رف 12');
  await expect(results).toContainText('مخزن الشرق');
  await expect(results).not.toContainText('خامة غير مطابقة');
  await expect(results).not.toContainText('رصيد غير كافي');
  await expect(results).not.toContainText('سُمك مختلف');
  const legacy=results.locator('li').filter({hasText:'باقي قديم'});
  await expect(legacy).toContainText('الخامة الأصلية مش مسجلة');
  await expect(legacy.getByRole('button',{name:'اختار القطعة'})).toHaveCount(0);
  await legacy.getByRole('button',{name:'سجّل قص القطعة'}).click();
  await expect(page.locator('#modal [name=width]')).toHaveValue('120');
  await expect(page.locator('#modal [name=volume]')).toHaveValue('0.18');
  await page.locator('#modal .modal-h .x').click();
  await page.evaluate(()=>posTap('raw'));
  await page.locator('#up_pick_mode').selectOption('piece');
  await page.locator('#up_pick_length_unit').selectOption('cm');
  for(const [name,value] of Object.entries({width:'120',length:'100',height:'10',count:'2',discount:'10'}))
    await page.locator('#up_pick_'+name).fill(value);
  await search.click();
  expect(await page.evaluate(()=>[cart.length,db.sales.length,db.stockMoves.length])).toEqual([0,0,0]);
  await results.locator('li').filter({hasText:'المخزن الرئيسي'}).filter({hasText:'باقي مطابق'}).getByRole('button',{name:'اختار القطعة'}).click();
  await expect(page.locator('#up_pick_width')).toHaveValue('120');
  await expect(page.locator('#up_pick_count')).toHaveValue('2');
  await expect(page.locator('#up_pick_discount')).toHaveValue('10');
  await expect(page.locator('#up_pick_info')).toContainText('2,160.00');
  await page.locator('#up_pick_width').fill('121');
  await expect(page.locator('#up_pick_add')).toBeDisabled();
  await page.locator('#up_pick_width').fill('120');
  await page.locator('#up_pick_add').click();
  await page.evaluate(()=>posCheckout());
  expect(await page.evaluate(()=>[db.sales.at(-1).total,db.sales.at(-1).items[0].pid,
    findProduct('exact').bq,findProduct('raw').qty])).toEqual([2160,'exact',{main:0,east:2},4]);
  expect(errors).toEqual([]);
});

test('recutting transfers one piece cost to finished stock and offcut and posts waste once',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{
    const geometry={width:100,length:100,height:10,density:25};
    db.products=[
      {id:'raw',name:'الخام',qty:1,bq:{main:1},cost:1000,price:2000,upholstery:{kind:'foam',density:25}},
      {id:'large',name:'الباقي الكبير',qty:2,bq:{main:1,east:1},cost:100,foamOffcut:geometry,foamCutSource:'raw',
        upholstery:{kind:'foamPiece',volumeRate:2000}},
      {id:'ready',name:'قطعة البيع',qty:0,bq:{main:0},cost:0,upholstery:{kind:'foamPiece',volumeRate:3000}},
      {id:'small',name:'الباقي الجديد',qty:0,bq:{main:0},cost:0,upholstery:{kind:'foamPiece',volumeRate:3000}}
    ];
    _rebuildProdIdx();
    snsOpenFoamCut('large',{width:60,length:100,height:10});
  });
  await expect(page.locator('#modal form [name=volume]')).toHaveValue('0.1');
  await page.getByRole('button',{name:/قطعة أو مقاس آخر/}).click();
  const parts=page.locator('#modal [data-cut-output]');
  await parts.nth(0).locator('[name=output]').selectOption('ready');
  await parts.nth(1).locator('[name=output]').selectOption('small');
  await parts.nth(1).locator('[name=type]').selectOption('offcut');
  for(const [key,value] of Object.entries({width:'70',length:'50',height:'10',count:'1'}))
    await parts.nth(1).locator('[name='+key+']').fill(value);
  await page.getByRole('button',{name:'احفظ ناتج القص'}).click();
  await expect(page.locator('#toast')).toContainText('راجع الحجم والمقاسات');
  expect(await page.evaluate(()=>db.stockMoves.length)).toBe(0);
  await parts.nth(1).locator('[name=width]').fill('35');
  await parts.nth(1).locator('[name=length]').fill('100');
  await page.evaluate(()=>{
    const form=document.querySelector('#modal form');
    void snsSaveFoamCut(form);
    void snsSaveFoamCut(form);
  });
  await expect(page.locator('#dlg')).toContainText('قطعة واحدة');
  await page.locator('#dlgYes').click();
  await expect.poll(()=>page.evaluate(()=>db.stockMoves.length)).toBe(3);
  expect(await page.evaluate(()=>{
    const movement=db.stockMoves.find(row=>row.cutResult);
    return {raw:findProduct('raw').qty,source:findProduct('large').bq,rows:db.products.slice(2).map(p=>[p.qty,p.cost,p.foamCutSource]),
      waste:[movement.cutResult.wasteVolume,movement.cutResult.wasteCost],
      ledgers:movement.postingLines.map(l=>[l.code,l.debit,l.credit])};
  })).toEqual({raw:1,source:{main:0,east:1},rows:[[1,60,'raw'],[1,35,'raw']],waste:[0.005,5],ledgers:[['5280',5,0],['1400',0,5]]});
  await page.evaluate(()=>{go('pos');posTap('ready');});
  await expect(page.locator('#up_pick_length_unit')).toHaveValue('cm');
  for(const [key,value] of Object.entries({width:'60',length:'100',height:'10'}))
    await expect(page.locator('#up_pick_'+key)).toHaveValue(value);
  await page.locator('#up_pick_add').click();
  await page.evaluate(()=>posCheckout());
  expect(await page.evaluate(()=>{
    const sale=db.sales.at(-1);
    return [sale.total,sale.cost,findProduct('small').qty,findProduct('small').cost,fatTrialBalance(sale.date,sale.date).balanced];
  })).toEqual([180,60,1,35,true]);
  expect(errors).toEqual([]);
});

test('fabric shortage distinguishes split roll length from low warehouse stock',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{
    db.products=['A','B'].map(roll=>({id:roll,name:'كتان أخضر',qty:2,bq:{main:1.5,east:0.5},
      price:100,upholstery:{kind:'fabric',roll,color:'أخضر'}}));
    _rebuildProdIdx();go('pos');
  });
  await page.evaluate(()=>posTap('A'));
  await page.locator('#up_pick_mode').selectOption('fabric_cm');
  await page.locator('#up_pick_amount').fill('240');
  await page.getByRole('button',{name:'دور على توب تاني بنفس الطلب'}).click();
  await expect(page.locator('#modal [name=length]')).toHaveValue('240');
  const results=page.locator('#snsFabricMatches');
  await expect(results.locator('li').filter({hasText:'المخزن الرئيسي'})).toContainText('الإجمالي يكفي لكن الطول موزّع');
  await expect(results.locator('li').filter({hasText:'مخزن الشرق'})).toContainText('إجمالي الرصيد أقل من المطلوب');
  expect(errors).toEqual([]);
});

test('supplier invoice creates a sized foam item inline and receipts post stock exactly once',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{
    db.suppliers=[{id:'supplier',name:'مورد تجريبي',balance:0}];
    db.settings.posVat=false;
    go('purchases');invoiceForm('purchase',null,'supplier');
  });
  await page.locator('#invBody tr').first().locator('input').first().fill('لوح اختبار');
  await page.locator('#invBody input[type=number]').nth(0).fill('5');
  await page.locator('#invBody input[type=number]').nth(1).fill('110');
  await page.locator('#inv_pm').selectOption('credit');
  await page.getByRole('button',{name:'صنف مخزون جديد'}).click();
  await expect(page.locator('#f_name')).toHaveValue('لوح اختبار');
  await expect(page.locator('#f_qty')).toHaveAttribute('readonly','');
  await page.getByRole('button',{name:'إلغاء',exact:true}).click();
  await expect(page.locator('#inv_pm')).toHaveValue('credit');
  await expect(page.locator('#invBody input[type=number]').nth(0)).toHaveValue('5');
  await page.getByRole('button',{name:'صنف مخزون جديد'}).click();
  await page.locator('#f_cat').selectOption('إسفنج');
  await expect(page.locator('#up_kind')).toHaveValue('foamPiece');
  for(const [id,value] of Object.entries({up_default_length:'200',up_default_width:'120',up_default_height:'10',up_pieceVolumeRate:'2000',up_default_discount:'10'}))
    await page.locator('#'+id).fill(value);
  await expect(page.locator('#up_foamProductPreview')).toContainText('432.00');
  await page.getByRole('button',{name:'احفظ واربط بالفاتورة'}).click();
  await expect(page.locator('#invBody')).toContainText('مرتبط:');
  expect(await page.evaluate(()=>[db.products[0].qty,db.stockMoves.length,db.purchases.length])).toEqual([0,0,0]);
  await expect(page.locator('#invBody input[type=number]').nth(1)).toHaveValue('110');
  await page.getByRole('button',{name:'حفظ الفاتورة',exact:true}).click();
  expect(await page.evaluate(()=>{
    const p=db.products[0],invoice=db.purchases[0];
    return {qty:p.qty,branch:p.bq.main,cost:p.cost,total:invoice.total,due:db.suppliers[0].balance,
      movements:db.stockMoves.filter(m=>m.ref===invoice.id).length};
  })).toEqual({qty:5,branch:5,cost:110,total:550,due:550,movements:1});
  await page.evaluate(()=>{go('pos');posTap(db.products[0].id);});
  await expect(page.locator('#up_pick_width')).toHaveValue('120');
  await expect(page.locator('#up_pick_length')).toHaveValue('200');
  await expect(page.locator('#up_pick_volume')).toHaveValue('0.24');
  await expect(page.locator('#up_pick_discount')).toHaveValue('10');
  await expect(page.locator('#up_pick_info')).toContainText('432.00');
  await page.locator('#up_pick_add').click();
  await page.evaluate(()=>posCheckout());
  expect(await page.evaluate(()=>[db.sales[0].total,db.sales[0].cost,db.products[0].qty,db.products[0].bq.main])).toEqual([432,110,4,4]);
  expect(errors).toEqual([]);
});

test('carton variant picker keeps custom price final and modal controls stacked',async({page})=>{
  await page.setViewportSize({width:1280,height:720});
  const errors=await openShop(page);
  await page.evaluate(()=>{
    db.settings.posVat=false;
    db.products=[{id:'trim',name:'ستارة اختبار',cat:'إكسسوارات',qty:120,bq:{main:120},price:40,cost:20,packSize:50,
      variants:[{name:'فضي',extra:150},{name:'ذهبي',extra:10}]}];
    _rebuildProdIdx();go('pos');posTap('trim');
  });
  await page.locator('#pickQty').fill('3');
  await expect(page.locator('#pickInfo')).toContainText('570.00');
  await page.locator('#pickCustomPrice').fill('40');
  await expect(page.locator('#pickInfo')).toContainText('120.00');
  await page.getByRole('button',{name:/ذهبي/}).click();
  await expect(page.locator('#pickInfo')).toContainText('120.00');
  await page.locator('#pickDisc').fill('10');
  await expect(page.locator('#pickInfo')).toContainText('110.00');
  const stacked=()=>page.locator('#modal').evaluate(el=>{
    const [head,body,foot]=Array.from(el.children).map(x=>x.getBoundingClientRect());
    return head.bottom<=body.top+1&&body.bottom<=foot.top+1&&foot.bottom<=innerHeight+1;
  });
  expect(await stacked()).toBe(true);
  await page.setViewportSize({width:390,height:650});
  expect(await stacked()).toBe(true);
  await page.locator('#snsPickerConfirm').click();
  await page.evaluate(()=>posCheckout());
  expect(await page.evaluate(()=>[db.sales[0].total,db.products[0].price,db.products[0].qty])).toEqual([110,40,117]);
  expect(errors).toEqual([]);
});

test('supplier free-text line remains non-stock and unresolved lookup is blocked',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{
    db.products=[{id:'existing',name:'مخزون تجريبي',qty:2,bq:{main:2,east:0},price:9,cost:5}];_rebuildProdIdx();
    go('purchases');invoiceForm('purchase');setLineProduct(0,'existing');
  });
  const stock=page.locator('#invBody [list=inv_stock_dl]');
  await stock.fill('اختيار خاطئ');
  await stock.blur();
  await page.getByRole('button',{name:'حفظ الفاتورة',exact:true}).click();
  await expect(page.locator('#toast')).toContainText('اسم ربط المخزون مش مطابق لصنف');
  await stock.fill('');
  await stock.blur();
  await page.locator('#invBody tr').first().locator('input').first().fill('مصاريف نقل');
  await page.locator('#invBody input[type=number]').nth(1).fill('50');
  await page.getByRole('button',{name:'حفظ الفاتورة',exact:true}).click();
  expect(await page.evaluate(()=>[db.purchases[0].items[0].pid,db.purchases[0].total,db.products[0].qty,db.stockMoves.length])).toEqual(['',50,2,0]);
  expect(errors).toEqual([]);
});

test('bulk foam retains a single per-volume price and purchase comparison leaves the draft open',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>productForm('', 'foam'));
  await expect(page.locator('#up_rawPriceSlot #f_price')).toBeVisible();
  await expect(page.locator('#up_pieceVolumeRate')).toBeHidden();
  for(const [id,value] of Object.entries({f_name:'خام اختبار',up_default_length:'200',up_default_width:'100',up_default_height:'10',
    f_price:'1000',up_default_discount:'10',f_cost:'400',f_qty:'1'}))
    await page.locator('#'+id).fill(value);
  await expect(page.locator('#up_foamProductPreview')).toContainText('180.00');
  await page.getByRole('button',{name:'حفظ',exact:true}).click();
  await expect(page.locator('#modalBg')).not.toHaveClass(/open/);
  await page.evaluate(()=>{
    const product=db.products[0];db.settings.posVat=false;
    db.purchases.push({id:'old-purchase',date:today(),branch:'main',items:[{pid:product.id,price:300}]});
    go('purchases');invoiceForm('purchase');setLineProduct(0,product.id);
  });
  await page.getByRole('button',{name:'راجع أسعار الشراء السابقة'}).click();
  await expect(page.locator('#snsPurchasePriceChanges')).toContainText('33.3%');
  await expect(page.locator('#invBody input[type=number]').nth(1)).toHaveValue('400');
  await expect(page.locator('#inv_date')).toBeVisible();
  await page.getByRole('button',{name:'إلغاء',exact:true}).click();
  await page.evaluate(()=>{go('pos');posTap(db.products[0].id);});
  await expect(page.locator('#up_pick_rate')).toHaveValue('1,000.00');
  await expect(page.locator('#up_pick_volume')).toHaveValue('0.2');
  await expect(page.locator('#up_pick_info')).toContainText('180.00');
  await page.locator('#up_pick_add').click();
  await page.evaluate(()=>posCheckout());
  expect(await page.evaluate(()=>[db.sales[0].total,db.products[0].qty])).toEqual([180,0.8]);
  expect(errors).toEqual([]);
});

test('legacy cloth recorded in metres sells a fraction and preserves the stock unit',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{
    db.settings.posVat=false;
    db.products=[{id:'soft',name:'سوفت تجريبي',cat:'أقمشة',unit:'متر',qty:5.43,bq:{main:5.43},price:90,cost:68}];
    _rebuildProdIdx();go('pos');posTap('soft');
  });
  const quantity=page.locator('#pickQty'),add=page.locator('#snsPickerConfirm');
  await expect(quantity).toHaveValue('');
  await expect(add).toBeDisabled();
  await quantity.fill('0.75');
  await expect(page.locator('#pickInfo')).toContainText('67.50');
  await expect(page.locator('#pickInfo')).toContainText('متر');
  await add.click();
  await page.evaluate(()=>posCheckout());
  expect(await page.evaluate(()=>[db.sales[0].total,db.sales[0].cost,db.sales[0].items[0].qty,
    Number(db.products[0].qty.toFixed(3)),Number(db.products[0].bq.main.toFixed(3))])).toEqual([67.5,51,0.75,4.68,4.68]);
  expect(errors).toEqual([]);
});

test('piece quantities are not silently rounded and a fixed discount stays fixed when the cart quantity changes',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{
    db.settings.posVat=false;
    db.products=[{id:'trim',name:'ستارة اختبار',qty:8,bq:{main:8},price:40,cost:20,variants:[{name:'فضي',extra:0}]},
      {id:'zero',name:'كردون كمبيوتر تجريبي',qty:1,bq:{main:1},price:0,cost:0}];
    _rebuildProdIdx();go('pos');posTap('zero');
  });
  await expect(page.locator('#snsPickerPriceHint')).toContainText('الصنف محتاج سعر بيع');
  await expect(page.locator('#snsPickerConfirm')).toBeDisabled();
  await page.evaluate(()=>{closeModal();posTap('trim');});
  const quantity=page.locator('#pickQty'),add=page.locator('#snsPickerConfirm');
  for(const invalid of ['0','-1']){
    await quantity.fill(invalid);
    await expect(add).toBeDisabled();
  }
  // r115 (طلب صاحب المحل): 1.5 قطعة بقت كمية سليمة في محل الأقمشة، ومحسوبة صح من غير تقريب
  await quantity.fill('1.5');
  await expect(add).toBeEnabled();
  await expect(page.locator('#pickInfo')).toContainText('60.00');
  await quantity.fill('2');
  await page.locator('#pickDisc').fill('10');
  await expect(page.locator('#pickInfo')).toContainText('70.00');
  await add.click();
  expect(await page.evaluate(()=>{cartQty(cart[0].lid,1);return [cart[0].qty,cart[0].discAmt,posCalc().total];})).toEqual([3,10,110]);
  await page.evaluate(()=>posCheckout());
  expect(await page.evaluate(()=>[db.sales[0].total,db.products[0].qty,db.products[1].qty])).toEqual([110,5,1]);
  expect(errors).toEqual([]);
});

test('catalog review identifies setup gaps and copies name dimensions only on explicit request',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{
    db.products=[{id:'foam',sku:'TAQ-F-001',name:'فوم اختبار 8 ملي | 120×200 سم | كثافة 18',cat:'فوم',unit:'قطعة',qty:3,bq:{main:3},price:70,cost:0},
      {id:'cloth',name:'سوفت',cat:'أقمشة',unit:'متر',qty:12,bq:{main:12},price:90,cost:68}];
    _rebuildProdIdx();go('products');
  });
  await page.getByRole('button',{name:'مراجعة جاهزية الأصناف'}).click();
  await expect(page.locator('#snsCatalogReviewRows')).toContainText('رصيد من غير تكلفة');
  await page.locator('#snsCatalogIssue').selectOption('foam');
  await expect(page.locator('#snsCatalogReviewRows')).not.toContainText('سوفت');
  await page.getByRole('button',{name:'افتح البطاقة'}).click();
  await expect(page.locator('#up_default_length')).toHaveValue('');
  await page.getByRole('button',{name:'استخدم المقاسات المكتوبة في الاسم'}).click();
  await expect(page.locator('#up_default_length')).toHaveValue('200');
  await expect(page.locator('#up_default_width')).toHaveValue('120');
  await expect(page.locator('#up_default_height')).toHaveValue('0.8');
  await expect(page.locator('#up_pieceVolumeRate')).toHaveValue('');
  await page.getByRole('button',{name:'إلغاء',exact:true}).click();
  expect(await page.evaluate(()=>[db.products[0].upholstery,db.products[0].price,db.products[0].qty,db.stockMoves.length])).toEqual([undefined,70,3,0]);
  expect(errors).toEqual([]);
});

test('on mobile a matching alternative preserves the cut unit and discount', async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  const errors=await openShop(page);
  await page.evaluate(()=>{
    db.products=[
      {id:'short',name:'قطن أزرق',qty:1,bq:{main:1},price:100,upholstery:{kind:'fabric',family:'قطن',color:'أزرق',roll:'SHORT'}},
      {id:'same',name:'قطن أزرق طويل',qty:4,bq:{main:4},price:100,cost:40,upholstery:{kind:'fabric',family:'قطن',color:'أزرق',roll:'SAME'}},
      {id:'dark',name:'قطن أزرق غامق',qty:4,bq:{main:4},price:100,upholstery:{kind:'fabric',family:'قطن',color:'أزرق غامق',roll:'DARK'}}
    ];
    _rebuildProdIdx();go('pos');posTap('short');
  });
  await page.locator('#up_pick_mode').selectOption('fabric_cm');
  await page.locator('#up_pick_amount').fill('240');
  await page.locator('#up_pick_discount').fill('10');
  await page.locator('#snsFindAlternativeRoll').click();
  const results=page.locator('#snsFabricMatches');
  await expect(results).toContainText('SAME');
  await expect(results).not.toContainText('DARK');
  await results.getByRole('button',{name:'اختار التوب',exact:true}).click();
  await expect(page.locator('#up_pick_mode')).toHaveValue('fabric_cm');
  await expect(page.locator('#up_pick_amount')).toHaveValue('240');
  await expect(page.locator('#up_pick_discount')).toHaveValue('10');
  await page.locator('#up_pick_add').click();
  await page.evaluate(()=>posCheckout());
  expect(await page.evaluate(()=>[db.sales.at(-1).total,findProduct('same').bq.main,findProduct('short').bq.main])).toEqual([216,1.6,1]);
  expect(errors).toEqual([]);
});

test('a regular centimetre sale returns as its own cut with the discounted refund', async ({page}) => {
  const errors=await openShop(page);
  await page.evaluate(()=>{
    db.products=[{id:'roll',name:'قماش أزرق',qty:3,bq:{main:3},price:100,cost:40,upholstery:{kind:'fabric',roll:'CUT-01'}}];
    _rebuildProdIdx();go('pos');posTap('roll');
  });
  await page.locator('#up_pick_mode').selectOption('fabric_cm');
  await page.locator('#up_pick_amount').fill('240');
  await page.locator('#up_pick_discount').fill('10');
  await page.locator('#up_pick_add').click();
  await page.evaluate(()=>{posCheckout();returnForm('sale',db.sales.at(-1).id);});
  await expect(page.locator('#modal')).toContainText('طول القماش المرتجع بالمتر');
  await page.locator('#modal .inv-items input').fill('1');
  await expect(page.locator('#retTotals')).toContainText('90.00');
  await page.locator('#modal .modal-f').getByRole('button',{name:/تأكيد/}).click();
  expect(await page.evaluate(()=>{
    const receipt=db.returns.at(-1);
    const cut=findProduct(receipt.items[0].remnantIds[0]);
    return [receipt.total,findProduct('roll').bq.main,cut.bq.main,cut.cost,fatTrialBalance(receipt.date,receipt.date).balanced];
  })).toEqual([90,0.6,1,40,true]);
  expect(errors).toEqual([]);
});

test('equal cuts can be picked from two rolls while keeping each cut continuous', async ({page}) => {
  const errors=await openShop(page);
  await page.evaluate(()=>{
    db.products=['R-A','R-B'].map(id=>({id,name:'قطن أخضر',price:100,qty:1.5,bq:{main:1.5},upholstery:{kind:'fabric',roll:id,color:'أخضر'}}));
    _rebuildProdIdx();go('pos');snsFabricFinder({query:'قطن أخضر',length:60,count:4});
  });
  const results=page.locator('#snsFabricMatches');
  await expect(results).toContainText('مفيش توب واحد');
  await expect(results.getByRole('button',{name:/اختار قصّات من التوب/})).toHaveCount(2);
  await results.getByRole('button',{name:/اختار قصّات من التوب/}).first().click();
  await expect(page.locator('#up_pick_count')).toHaveValue('2');
  await page.locator('#up_pick_add').click();
  await page.evaluate(()=>snsFabricFinder({query:'قطن أخضر',length:60,count:2}));
  await results.getByRole('button',{name:'اختار التوب',exact:true}).click();
  await page.locator('#up_pick_add').click();
  expect(await page.evaluate(()=>cart.map(line=>[line.pid,line.qty,line.measure.count]))).toEqual([['R-A',1.2,2],['R-B',1.2,2]]);
  await page.evaluate(()=>posCheckout());
  expect(await page.evaluate(()=>[db.sales.at(-1).total,...db.products.map(p=>p.bq.main)])).toEqual([240,0.3,0.3]);
  expect(errors).toEqual([]);
});

test('editing a quoted fabric measurement keeps the agreed rate and item discount', async ({page}) => {
  const errors=await openShop(page);
  await page.evaluate(()=>{
    db.products=[{id:'roll',name:'توب سعره اتغيّر',qty:4,bq:{main:4},price:130,cost:50,upholstery:{kind:'fabric',roll:'RATE'}}];
    _rebuildProdIdx();
    const q={id:'quote',status:'open',items:[{pid:'roll',name:'توب سعره اتغيّر',qty:2,price:90,grossUnit:100,lineDiscPct:10,measure:{mode:'m',amount:2}}]};
    db.quotes=[q];upholsteryQuote(q);upholsteryPicker(findProduct('roll'),cart[0].lid);
  });
  await expect(page.locator('#up_pick_discount')).toHaveValue('10');
  await page.locator('#up_pick_amount').fill('2.5');
  await expect(page.locator('#up_pick_info')).toContainText('225.00');
  await page.locator('#up_pick_add').click();
  await page.evaluate(()=>posCheckout());
  expect(await page.evaluate(()=>[db.sales.at(-1).total,db.sales.at(-1).items[0].lineDiscPct,findProduct('roll').bq.main])).toEqual([225,10,1.5]);
  expect(errors).toEqual([]);
});

test('mixed sale return labels each field with its item and stock unit on mobile',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  const errors=await openShop(page);
  await page.evaluate(()=>{
    db.products.push(
      {id:'cloth-label',name:'كتان أزرق',qty:6,bq:{main:6},cost:40,price:100,upholstery:{kind:'fabric',roll:'LABEL'}},
      {id:'boxes-label',name:'مشابك لون فضي',qty:8,bq:{main:8},cost:4,price:10,unit:'علبة'}
    );
    _rebuildProdIdx();
    db.sales.push({id:'mixed-label',no:16,sub:120,disc:0,vat:0,total:120,branch:'main',items:[
      {pid:'cloth-label',name:'كتان أزرق',qty:1,cost:40,price:100,measure:{mode:'fabric_cm',amount:100}},
      {pid:'boxes-label',name:'مشابك لون فضي',qty:2,cost:4,price:10,boxStock:true},
    ]});
    returnForm('sale','mixed-label');
  });
  const table=page.locator('#modal table');
  await expect(table.getByRole('row').filter({hasText:'كتان أزرق'})).toContainText('متر');
  await expect(table.getByRole('row').filter({hasText:'مشابك لون فضي'})).toContainText('علبة');
  await table.getByRole('spinbutton',{name:/كتان أزرق.*متر/}).fill('0.5');
  await table.getByRole('spinbutton',{name:/مشابك لون فضي.*علبة/}).fill('1');
  await expect(page.locator('#retTotals')).toContainText('60.00');
  expect(errors).toEqual([]);
});

test('opening CSV keeps barcode and notes and guards repeat imports and code collisions',async({page})=>{
  const errors=await openShop(page);
  await page.evaluate(()=>{
    CURRENT_ORG='opening-code-shop';CURRENT_ROLE='manager';
    sb.from=table=>({select:()=>({eq:()=>({maybeSingle:async()=>({
      data:table==='subscriptions'?{plan:'pro',status:'active',expires_at:'2099-01-01'}:
        {max_products:100,max_users:10,max_branches:4}
    })})})});
    db.products=[{id:'existing',sku:'KNOWN',barcode:'B-EX',name:'توب مسجل',qty:1,bq:{main:1}}];
    _rebuildProdIdx();
    window.uploadOpeningCsv=[
      'name,sku,barcode,price,cost,qty,unit,notes',
      'توب أول,NEW-01,000123,100,40,2,متر,رف أ3',
      'توب تاني,NEW-02,000124,120,60,4,متر,',
      'توب ثالث,NEW-09,000124,120,60,4,متر,',
      'توب من غير كود,,,80,20,5,متر,',
      'توب باركود موجود,NEW-03,B-EX,90,35,4,متر,',
      'توب باركود فقط,,B-ONLY,100,40,3,متر,'
    ].join('\n');
    csvPreview('products',window.uploadOpeningCsv);
  });
  const modal=page.locator('#modal');
  await expect(modal).toContainText('000123');
  await expect(modal).toContainText('اكتب كود صنف أو باركود');
  await expect(modal).toContainText('مشترك بين صنفين');
  await expect(modal).toContainText('موجود في المخزون');
  await modal.getByRole('button',{name:'استيراد 2 سجل',exact:true}).click();
  await expect.poll(()=>page.evaluate(()=>db.products.length)).toBe(3);
  expect(await page.evaluate(()=>{
    const first=db.products.find(p=>p.sku==='NEW-01');
    const second=db.products.find(p=>p.sku==='B-ONLY');
    return [[first.sku,first.barcode,first.notes,first.bq.main],[second.sku,second.barcode,second.bq.main],
      db.stockMoves.filter(row=>row.kind==='opening').map(row=>[row.delta,row.postingLines?.[0].debit])];
  })).toEqual([['NEW-01','000123','رف أ3',2],['B-ONLY','B-ONLY',3],[[2,80],[3,120]]]);
  await page.evaluate(()=>csvPreview('products',window.uploadOpeningCsv));
  await expect(modal.getByRole('button',{name:'استيراد 0 سجل',exact:true})).toBeDisabled();
  expect(errors).toEqual([]);
});
