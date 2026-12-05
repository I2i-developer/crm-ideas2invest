import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { test } from "node:test";
import { SourceTextModule, SyntheticModule } from "node:vm";
const require = createRequire(import.meta.url);
async function load(file, mocks) {
  const module = new SourceTextModule(await readFile(new URL(`../${file}`, import.meta.url), "utf8"));
  await module.link((name) => {
    assert.ok(mocks[name], name);
    return new SyntheticModule(Object.keys(mocks[name]), function () {
      for (const [key, value] of Object.entries(mocks[name])) this.setExport(key, value);
    });
  });
  await module.evaluate();
  return module.namespace;
}
const rules = await load("src/lib/sales/rules.js", { "chrono-node": require("chrono-node") });
const source = "aaaaaaaa-1111-4111-8111-111111111111";

test("default is New and every existing status has exactly one dedicated bucket", () => {
  assert.equal(rules.queueBucket(new URLSearchParams()).id, "new");
  const statuses = rules.SALES_BUCKETS.filter((bucket) => bucket.id !== "all").flatMap((bucket) => bucket.statuses);
  assert.deepEqual(statuses.slice().sort(), rules.SALES_STATUSES.slice().sort());
  assert.equal(new Set(statuses).size, statuses.length);
  assert.throws(() => rules.queueBucket(new URLSearchParams("bucket=new&status=Converted")), /does not belong/);
  assert.throws(() => rules.queueBucket(new URLSearchParams("bucket=invalid")), /valid lead bucket/);
  assert.equal(rules.queueBucket(new URLSearchParams("status=Follow up")).id, "all");
});

test("queue buckets filter before pagination and preserve source and shared lead access", async () => {
  const rows = rules.SALES_STATUSES.map((status, index) => ({
    id: index, status, source_id: source, assigned_user_ids: ["me"], archived_at: null,
  }));
  rows.push({ id: "private", status: "New", source_id: source, assigned_user_ids: ["other"], archived_at: null });
  rows.push({ id: "other-source", status: "New", source_id: "other", assigned_user_ids: ["me"], archived_at: null });
  const db = { from(table) {
    const predicates = [];
    let page;
    const query = {
      select() { return this; }, order() { return this; },
      eq(key, value) { predicates.push((row) => row[key] === value); return this; },
      is(key, value) { return this.eq(key, value); },
      in(key, values) { predicates.push((row) => values.includes(row[key])); return this; },
      contains(key, values) { predicates.push((row) => values.every((value) => row[key].includes(value))); return this; },
      range(first, last) { page = [first, last]; return this; },
      then(resolve, reject) {
        const matches = (table === "profiles" ? [] : rows).filter((row) => predicates.every((predicate) => predicate(row)));
        return Promise.resolve({ data: page ? matches.slice(page[0], page[1] + 1) : matches, count: matches.length }).then(resolve, reject);
      },
    };
    return query;
  } };
  const api = await load("src/app/api/sales/route.js", {
    "@/lib/sales/server": {
      salesContext: async () => ({ db, role: "sales", user: { id: "me" }, profile: { name: "Caller" } }),
      salesJson: (value) => value, salesError: (error) => { throw error; },
    },
    "@/lib/sales/rules": rules, "@/lib/audit/logger": { writeAuditLog: async () => {} },
  });
  const get = (extra = "") => api.GET(new Request(`https://crm.test/api/sales?source=${source}&${extra}`));
  assert.deepEqual((await get()).leads.map((row) => row.status), ["New"]);
  for (const bucket of rules.SALES_BUCKETS) {
    const result = await get(`bucket=${bucket.id}`);
    assert.equal(result.total, bucket.statuses.length);
    assert.ok(result.leads.every((row) => bucket.statuses.includes(row.status)));
    assert.ok(result.leads.every((row) => row.id !== "private" && row.id !== "other-source"));
  }
  rows[0].status = "RNR-1";
  assert.equal((await get()).total, 0);
  assert.equal((await get("bucket=retry&status=RNR-1")).total, 2);
});
