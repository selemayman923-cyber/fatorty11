// r153 (جاهزية لعملاء كتير): محل مايقدرش يشوف ولا يكتب ولا يحسب في محل تاني — حتى لو نادى الدوال مباشرة.
// صاحب «المحل التاني» (otherOwner) بيحاول على «المحل الرئيسي» (mainShop): قراءة كل الجداول، كتابة مباشرة، وكل دالة sns_* بتاخد p_org.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { ids, createAccountingDatabase, asActor, applyBatch } = require('./accounting-postgres-fixture');

(async () => {
  const pg = await createAccountingDatabase();
  for (const f of ['sns-warehouse-requests.sql', 'sns-r62-operations.sql', 'sns-r66-invoice-permissions.sql', 'org-party-balances.sql', 'sns-r72-staff-finance-compat.sql'])
    await pg.exec(await fs.readFile('supabase/' + f, 'utf8'));
  await pg.exec(await fs.readFile('tools/fixtures/stock-reservations.sql.reference', 'utf8'));
  for (const f of ['sns-r75-stock-integrity.sql', 'sns-r76-supplier-finance.sql', 'sns-r117-cairo-date.sql', 'sns-r82-warehouse-availability.sql'])
    await pg.exec(await fs.readFile('supabase/' + f, 'utf8'));

  // the main shop has data: a customer and a product, written by its owner the normal way
  const batch = (changes) => ({ p_batch: require('node:crypto').randomUUID(), p_upserts: changes.map(c => ({ kind: c.kind, local_id: c.local_id, data: c.data, base: null })), p_deletes: [], p_settings: null, p_settings_base: null });
  for (const [kind, id, data] of [['customers', 'c-secret', { id: 'c-secret', name: 'عميل سري', phone: '0100', balance: 0 }], ['products', 'p-secret', { id: 'p-secret', name: 'صنف سري', qty: 3, bq: { main: 3 }, cost: 1, price: 2 }]])
    await pg.query('insert into public.v2_records(user_id,org_id,kind,local_id,data) values($1,$2,$3,$4,$5)', [ids.owner, ids.mainShop, kind, id, data]);
  const seeded = +(await pg.query("select count(*) n from public.v2_records where org_id=$1", [ids.mainShop])).rows[0].n;
  assert.ok(seeded >= 1, 'setup: the main shop needs data');

  // 1) reading: every table that has org_id
  const tables = (await pg.query(`select c.relname t from pg_class c join pg_namespace n on n.oid=c.relnamespace
    join pg_attribute a on a.attrelid=c.oid and a.attname='org_id' and not a.attisdropped
    where n.nspname='public' and c.relkind='r'`)).rows.map(r => r.t);
  assert.ok(tables.includes('v2_records'), 'v2_records must be checked');
  const leaks = [];
  for (const t of tables) {
    const rows = await asActor(pg, ids.otherOwner, tx => tx.query(`select count(*) n from public.${t} where org_id=$1`, [ids.mainShop]))
      .then(r => +r.rows[0].n, e => (/permission denied/.test(e.message) ? 0 : 'error: ' + e.message.slice(0, 80)));
    if (rows !== 0) leaks.push(`${t}: ${rows}`);
  }
  assert.deepEqual(leaks, [], 'another shop can read the main shop');

  // 2) direct writes on the main shop
  for (const sql of [
    ["insert into public.v2_records(user_id,org_id,kind,local_id,data) values($1,$2,'customers','x',$3)", [ids.otherOwner, ids.mainShop, { id: 'x', name: 'دخيل' }]],
    ["update public.v2_records set data=data||'{\"name\":\"اتغير\"}' where org_id=$1", [ids.mainShop]],
    ["delete from public.v2_records where org_id=$1", [ids.mainShop]],
    ["insert into public.org_members(org_id,user_id,role) values($1,$2,'manager')", [ids.mainShop, ids.otherOwner]],
    ["update public.orgs set owner_id=$2 where id=$1", [ids.mainShop, ids.otherOwner]],
  ]) {
    const result = await asActor(pg, ids.otherOwner, tx => tx.query(sql[0], sql[1])).then(r => r.affectedRows ?? r.rowCount ?? 0, () => 0);
    assert.equal(result, 0, 'a direct write went through: ' + sql[0].slice(0, 60));
  }
  assert.equal(+(await pg.query("select count(*) n from public.v2_records where org_id=$1", [ids.mainShop])).rows[0].n, seeded, 'main shop data changed');
  assert.equal((await pg.query("select count(*) n from public.org_members where org_id=$1 and user_id=$2", [ids.mainShop, ids.otherOwner])).rows[0].n, 0);

  // 3) every public sns_* function that takes p_org, called on the main shop
  const fns = (await pg.query(`select p.proname, pg_get_function_identity_arguments(p.oid) args
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname like 'sns\\_%' and pg_get_function_identity_arguments(p.oid) like 'p_org uuid%'`)).rows;
  assert.ok(fns.length >= 5, 'expected several shop functions, got ' + fns.length);
  const opened = [];
  for (const { proname, args } of fns) {
    const params = args.split(',').map(a => a.trim().split(/\s+/));
    const values = params.map(([name, ...type]) => {
      const t = type.join(' ');
      if (name === 'p_org') return ids.mainShop;
      if (/uuid/.test(t)) return require('node:crypto').randomUUID();
      if (/jsonb|json/.test(t)) return /rows|changes|items|lines/.test(name) ? '[]' : '{}';
      if (/int|numeric|bigint/.test(t)) return 1;
      if (/bool/.test(t)) return false;
      if (/date/.test(t)) return '2026-12-01';
      if (/\[\]/.test(t)) return '{}';
      return 'x';
    });
    const call = `select * from public.${proname}(${values.map((_, i) => '$' + (i + 1)).join(',')})`;
    const out = await asActor(pg, ids.otherOwner, tx => tx.query(call, values)).then(r => r.rows, e => ({ error: e.message }));
    if (out.error) continue; // refused: good
    const text = JSON.stringify(out);
    if (/عميل سري|صنف سري|c-secret|p-secret/.test(text)) opened.push(proname + ' returned the main shop\'s data');
  }
  assert.deepEqual(opened, [], 'a function let another shop read the main shop');
  // the sync batch itself is refused for the other owner
  await assert.rejects(applyBatch(pg, ids.otherOwner, ids.mainShop, batch([{ kind: 'customers', local_id: 'y', op: 'upsert', data: { id: 'y', name: 'دخيل' } }])), /FORBIDDEN|OWNER|MEMBER|denied/i);
  console.log(`PASS r153 shop isolation: ${tables.length} tables unreadable, 5 direct writes refused, ${fns.length} shop functions leak nothing, sync refused for another shop`);
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
