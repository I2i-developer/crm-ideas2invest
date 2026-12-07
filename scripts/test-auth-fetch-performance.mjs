import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile } from "node:fs/promises";
import { createContext, SourceTextModule, SyntheticModule } from "node:vm";

async function fixture() {
  const calls = [];
  let authChanged;
  const context = createContext({ Headers, Response, Date, Request, fetch: (input, options) =>
    new Promise((resolve, reject) => calls.push({ input, options, resolve, reject })) });
  const module = new SourceTextModule(await readFile(new URL("../src/lib/authFetch.js", import.meta.url), "utf8"), { context });
  await module.link(() => new SyntheticModule(["supabase"], function () {
    this.setExport("supabase", { auth: {
      getSession: async () => ({ data: { session: { access_token: "first-user", expires_at: Date.now() / 1000 + 3600 } } }),
      onAuthStateChange(callback) { authChanged = callback; },
    } });
  }, { context }));
  await module.evaluate();
  const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
  return { api: module.namespace.authFetch, calls, tick, auth: (token) => authChanged("SIGNED_IN", { access_token: token }) };
}
test("concurrent GETs share one network read and independent readable responses, without stale caching", async () => {
  const f = await fixture();
  const a = f.api("/api/notifications"), b = f.api("/api/notifications");
  await f.tick();
  assert.equal(f.calls.length, 1);
  f.calls[0].resolve(Response.json({ value: 1 }));
  assert.equal((await (await a).json()).value, 1);
  assert.equal((await (await b).json()).value, 1);
  const next = f.api("/api/notifications");
  await f.tick(); assert.equal(f.calls.length, 2);
  f.calls[1].resolve(Response.json({ value: 2 }));
  assert.equal((await (await next).json()).value, 2);
});
test("mutations and auth changes invalidate pending reads; abortable requests stay independent", async () => {
  const f = await fixture();
  const old = f.api("/api/data"); await f.tick();
  const write = f.api("/api/data", { method: "PATCH" }); await f.tick();
  f.calls[1].resolve(Response.json({ ok: true })); await write;
  const fresh = f.api("/api/data"); await f.tick();
  assert.equal(f.calls.length, 3);
  f.auth("second-user");
  const otherUser = f.api("/api/data"); await f.tick();
  assert.equal(f.calls.length, 4);
  const abortA = f.api("/api/data", { signal: new AbortController().signal });
  const abortB = f.api("/api/data", { signal: new AbortController().signal });
  await f.tick();
  assert.equal(f.calls.length, 6);
  for (const call of [f.calls[0], ...f.calls.slice(2)]) call.resolve(Response.json({ ok: true }));
  await Promise.all([old, fresh, otherUser, abortA, abortB]);
});
