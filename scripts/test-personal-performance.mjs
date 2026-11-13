import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { SourceTextModule, SyntheticModule } from "node:vm";

async function load(path, mocks = {}) {
  const module = new SourceTextModule(await readFile(new URL(`../${path}`, import.meta.url), "utf8"));
  await module.link((name) => {
    assert.ok(mocks[name], name);
    return new SyntheticModule(Object.keys(mocks[name]), function () {
      for (const [key, value] of Object.entries(mocks[name])) this.setExport(key, value);
    });
  });
  await module.evaluate();
  return module.namespace;
}

const { parseWorkPoints } = await load("src/lib/eodWorkPoints.js");
const metrics = await load("src/lib/personalPerformance.js");

test("hyphen lines nest without advancing main numbering or discarding a leading bullet", () => {
  assert.deepEqual(parseWorkPoints("1. Reviewed cases\r\n  - Sent a reminder\r\n-Updated status\n\n2) Called client\n-"), [
    { text: "Reviewed cases", children: ["Sent a reminder", "Updated status"] },
    { text: "Called client", children: [] },
  ]);
  assert.deepEqual(parseWorkPoints("- First entry\n- Follow-up"), [{ text: "First entry", children: ["Follow-up"] }]);
});

test("performance separates current workload from period activity using India dates", () => {
  const range = metrics.performanceRange(7, new Date("2026-11-12T19:00:00Z"));
  assert.equal(range.from, "2026-11-07");
  assert.equal(range.to, "2026-11-13");
  assert.equal(range.start, "2026-11-06T18:30:00.000Z");
  assert.equal(range.end, "2026-11-13T18:30:00.000Z");
  const completed = { id: "a", status: "Completed", completed_at: "2026-11-12T19:00:00Z", due_date: "2026-11-12" };
  const data = metrics.summarizePersonalPerformance({ range,
    tasks: [completed, completed, { id: "b", status: "Pending", due_date: "2026-11-12" },
      { id: "c", status: "Pending", due_date: "2026-11-13" }, { id: "d", status: "Cancelled" },
      { id: "e", status: "Completed", completed_at: "2026-10-01T00:00:00Z" }],
    reports: [{ status: "Reviewed" }, { status: "Draft" }],
    work: [{ task_date: range.to, status: "Done" }, { task_date: range.to, status: "Cancelled" }],
    calls: [{ created_at: "2026-11-12T18:30:00Z", connected: true, status: "Meeting Schedule" }],
  });
  assert.equal(data.open, 2);
  assert.equal(data.overdue, 1);
  assert.equal(data.completed, 1);
  assert.equal(data.onTime, 0);
  assert.equal(data.withDueDate, 1);
  assert.equal(data.submitted, 1);
  assert.equal(data.reviewed, 1);
  assert.equal(data.drafts, 1);
  assert.equal(data.trackedDone, 1);
  assert.equal(data.meetings, 1);
  assert.deepEqual(data.trend.at(-1), { date: range.to, completed: 1, calls: 1, connected: 1, work: 1 });
});

test("performance API scopes every query to the authenticated user and rejects other roles", async () => {
  let role = "sales", user = { id: "signed-in" }, active = true;
  const queries = [];
  const db = { from(table) {
    const filters = {};
    return {
      select() { return this; },
      eq(key, value) { filters[key] = value; return this; },
      gte() { return this; }, lte() { return this; }, lt() { return this; }, is() { return this; }, order() { return this; },
      async maybeSingle() { assert.equal(filters.id, "signed-in"); return { data: { is_active: active } }; },
      async range() { queries.push([table, filters]); return { data: [] }; },
    };
  } };
  const api = await load("src/app/api/my-performance/route.js", {
    "next/server": { NextResponse: Response },
    "@/lib/supabaseServer": { createClient: async () => db },
    "@/lib/auth/permissions": { getAuthContext: async () => ({ user, role }), canSubmitEod: (value) => ["sales", "operations"].includes(value) },
    "@/lib/tasks/assignees": { getTaskDataClient: () => db },
    "@/lib/personalPerformance": metrics,
  });
  const get = (query = "?days=7&user_id=other") => api.GET(new Request(`https://crm.test/api/my-performance${query}`));
  const response = await get();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(queries.splice(0), [
    ["tasks", { "task_assignments.user_id": "signed-in" }],
    ["operation_eod_reports", { created_by: "signed-in" }],
    ["sales_activities", { actor_id: "signed-in", kind: "call" }],
  ]);
  role = "operations";
  assert.equal((await get()).status, 200);
  assert.deepEqual(queries.splice(0).at(-1), ["operation_self_tasks", { created_by: "signed-in", is_archived: false }]);
  assert.equal((await get("?days=365")).status, 400);
  active = false;
  assert.equal((await get()).status, 403);
  role = "admin";
  assert.equal((await get()).status, 403);
  user = null;
  assert.equal((await get()).status, 401);
  assert.equal(queries.length, 0);
});
