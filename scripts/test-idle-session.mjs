import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile } from "node:fs/promises";
import { SourceTextModule, createContext } from "node:vm";

const context = createContext({ atob });
const mod = new SourceTextModule(await readFile(new URL("../src/lib/auth/idleSession.js", import.meta.url), "utf8"), { context });
await mod.link(() => {});
await mod.evaluate();
const { IDLE_TIMEOUT_MS: HOUR, startIdleMonitor, idleSessionKey } = mod.namespace;

function fixture(saved, blocked = false) {
  let clock = 10_000_000;
  let expired = 0;
  let interval;
  const values = new Map(saved === undefined ? [] : [["login", String(saved)]]);
  const windowEvents = new Map(), documentEvents = new Map();
  const target = {
    localStorage: {
      getItem: (key) => { if (blocked) throw Error("disabled"); return values.get(key) ?? null; },
      setItem: (key, value) => { if (blocked) throw Error("disabled"); values.set(key, value); },
    },
    addEventListener: (name, callback) => windowEvents.set(name, callback),
    removeEventListener: (name) => windowEvents.delete(name),
    setInterval: (callback) => { interval = callback; return 1; },
    clearInterval: () => { interval = null; },
  };
  const doc = {
    visibilityState: "visible",
    addEventListener: (name, callback) => documentEvents.set(name, callback),
    removeEventListener: (name) => documentEvents.delete(name),
  };
  const stop = startIdleMonitor({ key: "login", target, doc, now: () => clock, onTimeout: () => expired++ });
  return { values, doc, stop, get expired() { return expired; },
    advance(ms) { clock += ms; }, tick() { interval?.(); },
    event(name, data = {}) { windowEvents.get(name)?.(data); },
    visibility() { documentEvents.get("visibilitychange")?.(); },
    get listeners() { return windowEvents.size + documentEvents.size; },
  };
}

test("logs out exactly once at one hour, cleans up and never counts a background tick as activity", () => {
  const f = fixture();
  f.advance(HOUR - 1); f.tick(); assert.equal(f.expired, 0);
  f.advance(1); f.tick(); f.tick(); f.event("pointerdown");
  assert.equal(f.expired, 1); assert.equal(f.listeners, 0);
});

test("real activity extends login, but expired first interaction cannot revive it", () => {
  const f = fixture(); f.advance(HOUR - 1000); f.event("input");
  f.advance(2000); f.tick(); assert.equal(f.expired, 0);
  f.advance(HOUR); f.event("keydown"); assert.equal(f.expired, 1);
});

test("refresh/remount preserves the deadline, and wake/focus checks suspended time", () => {
  const f = fixture(10_000_000 - HOUR); assert.equal(f.expired, 1);
  const g = fixture(); g.doc.visibilityState = "hidden";
  g.advance(HOUR); g.doc.visibilityState = "visible"; g.visibility();
  assert.equal(g.expired, 1);
  const h = fixture(); h.advance(HOUR); h.event("focus"); assert.equal(h.expired, 1);
});

test("other tabs' latest activity keeps this tab active; synthetic/hidden activity does not", () => {
  const f = fixture(); f.advance(HOUR - 1);
  f.values.set("login", String(10_000_000 + HOUR - 1)); f.event("storage", { key: "login" });
  f.advance(2); f.tick(); assert.equal(f.expired, 0); f.stop();
  const g = fixture(); g.advance(HOUR - 1); g.event("pointermove", { isTrusted: false });
  g.advance(1); g.tick(); assert.equal(g.expired, 1);
  const h = fixture(); h.doc.visibilityState = "hidden"; h.advance(HOUR - 1); h.event("input");
  h.advance(1); h.tick(); assert.equal(h.expired, 1);
});

test("storage failures degrade to memory and cleanup is safe", () => {
  const f = fixture(undefined, true); f.advance(HOUR); f.tick(); assert.equal(f.expired, 1);
  const g = fixture(); g.stop(); g.advance(HOUR); g.tick(); assert.equal(g.expired, 0);
});

test("identity is stable across refresh tokens and separate for new logins/users", () => {
  const session = (id, login, suffix) => ({ user: { id }, access_token: `x.${Buffer.from(JSON.stringify({ session_id: login })).toString("base64url")}.${suffix}` });
  assert.equal(idleSessionKey(session("one", "login1", "a")), idleSessionKey(session("one", "login1", "b")));
  assert.notEqual(idleSessionKey(session("one", "login1")), idleSessionKey(session("one", "login2")));
  assert.notEqual(idleSessionKey(session("one", "login1")), idleSessionKey(session("two", "login1")));
  assert.equal(idleSessionKey(null), null);
});
