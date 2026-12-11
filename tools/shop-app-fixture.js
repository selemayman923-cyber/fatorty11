const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {webcrypto}=require('node:crypto');
const {JSDOM,VirtualConsole}=require('jsdom');
const {ids,asActor,applyBatch}=require('./accounting-postgres-fixture');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
function createShopApp(pg, actor, role) {
  const errors = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', error => errors.push(error.message));
  let businessDay = '2026-10-01';
  let lostReply = false;
  let cloudReadError = null;
  let lastBatch;
  const sentBatches = [];
  const client = {
    auth: {
      getSession: async () => ({ data: { session: null } }),
      onAuthStateChange: () => {},
    },
    from(table) {
      let filter;
      const select = {
        select: () => select,
        eq(column, value) { assert.equal(column, table === 'plan_limits' ? 'plan' : 'org_id'); filter = value; return select; },
        order() { return select; },
        async range(first, last) {
          assert.equal(table, 'v2_records');
          if (cloudReadError) return { error: cloudReadError };
          return asActor(pg, actor, async tx => ({ data: (await tx.query(
            'select id,kind,local_id,data from public.v2_records where org_id=$1 order by id limit $2 offset $3',
            [filter, last - first + 1, first],
          )).rows }));
        },
        async maybeSingle() {
          const query = {
            v2_settings: 'select data from public.v2_settings where org_id=$1',
            subscriptions: 'select plan,status,expires_at from public.subscriptions where org_id=$1',
            plan_limits: 'select max_users,max_products,max_branches from public.plan_limits where plan=$1',
          }[table];
          assert.ok(query, 'Unexpected table: ' + table);
          return asActor(pg, actor, async tx => ({ data: (await tx.query(query, [filter])).rows[0] }));
        },
      };
      return select;
    },
    async rpc(name, request) {
      if(['sns_can_manage_party_balances','sns_can_post_staff_finance'].includes(name))return asActor(pg,actor,async tx=>({data:(await tx.query('select public.'+name+'($1) as allowed',[request.p_org])).rows[0].allowed}));
      if(name==='sns_supplier_finance_ready')return asActor(pg,actor,async tx=>({data:(await tx.query('select public.sns_supplier_finance_ready() as version')).rows[0].version}));
      if(name==='sns_stock_events_ready')return asActor(pg,actor,async tx=>({data:(await tx.query('select public.sns_stock_events_ready() as version')).rows[0].version}));
      assert.equal(name, 'sns_apply_changes_checked');
      try {
        lastBatch = JSON.parse(JSON.stringify(request));
        sentBatches.push(lastBatch.p_batch);
        const data = await applyBatch(pg, actor, request.p_org, request);
        if(lostReply){
          lostReply=false;
          return { error: Object.assign(new Error('reply lost after commit'), { code: 'PGRST000' }) };
        }
        return { data };
      } catch (error) {
        return { error };
      }
    },
  };
  const dom = new JSDOM(html, {
    url: 'https://accounting.sns.test',
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    virtualConsole,
    beforeParse(window) {
      Object.defineProperty(window.crypto, 'subtle', {value:webcrypto.subtle});
      window.TextEncoder=TextEncoder;
      window.structuredClone=structuredClone;
      window.localStorage.setItem('fat_mode', 'online');
      window.supabase = { createClient: () => client };
      window.scrollTo = () => {};
      Object.defineProperty(window.navigator, 'onLine', { value: false, configurable: true });
      window.Date = class FixedDate extends Date {
        constructor(...args) {
          super(...(args.length ? args : [businessDay + 'T12:00:00']));
        }
        static now() { return new FixedDate().getTime(); }
      };
    },
  });
  const { window } = dom;
  const evalJs = code => window.eval(code);
  const call = (fn, arg) => evalJs('(' + fn.toString() + ')(' + JSON.stringify(arg) + ')');
  call(({ actor, role, org, ownerId }) => {
    CURRENT_UID = actor;
    CURRENT_ORG = org;
    CURRENT_ROLE = role;
    CURRENT_ORG_OWNED = actor === ownerId;
    V2_READY = true;
    db.settings.role = role;
    db.settings.company = 'SNS close test';
    db.settings.vat = 0;
    db.settings.cashierMustShift = false;
    db.settings.autoPrintReceipt = false;
    db.settings.waAutoReceipt = false;
    db.branches = [{ id: 'main', name: 'الرئيسي' }];
    db.settings.activeBranch = 'main';
    confirmBox = async () => true;
    fatAskAccount = async () => 'cash';
  }, { actor, role, org: ids.mainShop, ownerId: ids.owner });

  async function sync() {
    await evalJs('syncV2()');
    assert.equal(evalJs('snsReadOutbox()'), null, 'sync left unsent changes');
  }

  async function hydrateFromDatabase() {
    const rows = await asActor(pg, actor, async tx => (
      await tx.query('select kind,local_id,id,data from public.v2_records where org_id=$1', [ids.mainShop])
    ).rows);
    const settings = await asActor(pg, actor, async tx => (
      await tx.query('select data from public.v2_settings where org_id=$1', [ids.mainShop])
    ).rows[0]?.data);
    call(({ rows, settings }) => {
      V2_SNAP = {};
      V2_IDMAP = {};
      for (const kind of V2_KINDS) db[kind] = [];
      for (const record of rows) {
        if (!V2_KINDS.includes(record.kind)) continue;
        db[record.kind].push(record.data);
        (V2_SNAP[record.kind] ||= {})[record.local_id] = snapStr(record.data);
        (V2_IDMAP[record.kind] ||= {})[record.local_id] = record.id;
      }
      for (const key of V2_SETTINGS_KEYS) if (settings?.[key] !== undefined) db[key] = settings[key];
      if (settings) V2_SNAP.__settings = snapStr(settings);
      db.settings.role = CURRENT_ROLE;
      migrate();
      _rebuildProdIdx();
      _rebuildCustIdx();
    }, { rows, settings });
  }

  function setInput(id, value) {
    const input = window.document.getElementById(id);
    assert.ok(input, id);
    input.value = String(value);
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
    input.dispatchEvent(new window.Event('change', { bubbles: true }));
  }

  return {
    window, evalJs, call, sync, hydrateFromDatabase, setInput, errors, sentBatches,
    batch() { return lastBatch; },
    loseReply() { lostReply = true; },
    cloudFailure(error) { cloudReadError = error; },
    online(value) { Object.defineProperty(window.navigator, 'onLine', { value }); },
    day(value) { businessDay = value; },
    async pay(action, arg, amount, account = 'cash') {
      call(({ amount, account }) => { promptBox = async () => amount; fatAskAccount = async () => account; }, { amount, account });
      await call(action, arg);
    },
    close() { window.close(); },
  };
}

module.exports={createShopApp};
