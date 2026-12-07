import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { SourceTextModule, SyntheticModule } from "node:vm";
const require = createRequire(import.meta.url);
async function load(path, mocks = {}) {
  const module = new SourceTextModule(await readFile(new URL(`../${path}`, import.meta.url), "utf8"));
  await module.link((name) => new SyntheticModule(Object.keys(mocks[name]), function () {
    for (const [key, value] of Object.entries(mocks[name])) this.setExport(key, value);
  }));
  await module.evaluate();
  return module.namespace;
}
const range = await load("src/lib/sales/summaryRange.js");
const rules = await load("src/lib/sales/rules.js", { "chrono-node": require("chrono-node") });
test("summary validates real inclusive dates and limits future or excessively long ranges", () => {
  assert.deepEqual(range.validateSummaryRange("2026-01-01", "2026-12-31", "2026-12-31"), { from: "2026-01-01", to: "2026-12-31" });
  for (const [from, to] of [["2026-02-30","2026-03-01"], ["2026-12-05","2026-12-04"], ["2025-01-01","2026-12-01"], ["2026-12-01","2027-01-01"], ["","2026-12-01"]]) {
    assert.throws(() => range.validateSummaryRange(from, to, "2026-12-07"));
  }
});
test("summary uses authenticated RPC, supports all sources and reports a missing migration", async () => {
  let args, missing = false;
  const api = await load("src/app/api/sales/summary/route.js", {
    "@/lib/sales/server": {
      salesContext: async () => ({ role: "sales", supabase: { rpc: async (name, params) => {
        assert.equal(name, "sales_range_summary"); args = params;
        return missing ? { error: { code: "PGRST202" } } : { data: { totals: { dialed: 15001 } } };
      } } }),
      salesJson: (data, status = 200) => ({ data, status }), salesError: (e) => ({ status: 400, data: { error: e.message } }),
    },
    "@/lib/sales/rules": rules, "@/lib/sales/summaryRange": range,
  });
  const get = () => api.GET(new Request("https://crm.test/api/sales/summary?from=2026-01-01&to=2026-01-02&user_id=someone-else"));
  assert.equal((await get()).data.totals.dialed, 15001);
  assert.deepEqual(args, { p_from: "2026-01-01", p_to: "2026-01-02", p_source: null });
  missing = true;
  assert.equal((await get()).status, 503);
});

const PGlite = process.env.PGLITE_MODULE ? require(process.env.PGLITE_MODULE).PGlite : null;
test("summary SQL counts full data, respects IST and role boundaries, and preserves records", { skip: !PGlite }, async () => {
  const db = new PGlite();
  const a = "00000000-0000-4000-8000-000000000001", b = "00000000-0000-4000-8000-000000000002";
  const source = "aaaaaaaa-1111-4111-8111-111111111111";
  try {
    await db.exec(`
      CREATE ROLE anon; CREATE ROLE authenticated; CREATE SCHEMA auth;
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT current_setting('test.uid',true)::uuid $$;
      CREATE FUNCTION sales_actor_role() RETURNS text LANGUAGE sql AS $$ SELECT nullif(current_setting('test.role',true),'') $$;
      CREATE FUNCTION sales_resolve_source(uuid) RETURNS uuid LANGUAGE sql AS $$ SELECT $1 $$;
      CREATE TABLE sales_leads(id uuid PRIMARY KEY,source_id uuid,status text,archived_at timestamptz,updated_at timestamptz,assigned_user_ids uuid[]);
      CREATE TABLE sales_activities(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,lead_id uuid,actor_id uuid,kind text,status text,connected boolean,created_at timestamptz);
      INSERT INTO sales_leads VALUES ('${a}','${source}','New',null,now(),ARRAY['${a}']::uuid[]),('${b}','${source}','New',null,now(),ARRAY['${b}']::uuid[]);
      INSERT INTO sales_activities(lead_id,actor_id,kind,status,connected,created_at)
      SELECT '${a}','${a}','call','Meeting Schedule',true,'2026-01-01T18:30:00Z' FROM generate_series(1,15001);
      INSERT INTO sales_activities(lead_id,actor_id,kind,status,connected,created_at) VALUES
      ('${a}','${a}','call','RNR-1',false,'2026-01-01T18:29:59Z'),
      ('${a}','${a}','call','RNR-1',false,'2026-01-02T18:30:00Z'),
      ('${b}','${b}','call','Converted',true,'2026-01-02T00:00:00Z');
    `);
    const sql = await readFile(new URL("../supabase/migrations/202612070001_sales_range_summary_performance.sql", import.meta.url), "utf8");
    await db.exec(sql); await db.exec(sql);
    await db.exec(`SET test.uid='${a}'; SET test.role='sales'`);
    const get = async () => (await db.query("SELECT sales_range_summary('2026-01-02','2026-01-02') AS summary")).rows[0].summary;
    let summary = await get();
    assert.equal(summary.totals.dialed, 15001);
    assert.equal(summary.totals.meetings, 15001);
    assert.equal(summary.active_leads, 1);
    assert.equal(summary.daily.length, 1);
    await db.exec("SET test.role='admin'");
    summary = await get();
    assert.equal(summary.totals.dialed, 15002);
    assert.equal(summary.active_leads, 2);
    assert.equal((await db.query("SELECT count(*)::int AS n FROM sales_activities")).rows[0].n, 15004);
    await db.exec("SET test.role=''");
    await assert.rejects(get(), /Forbidden/);
    assert.equal((await db.query("SELECT has_function_privilege('anon','sales_range_summary(date,date,uuid)','execute') AS allowed")).rows[0].allowed, false);
  } finally { await db.close(); }
});
