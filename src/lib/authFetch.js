import { supabase } from "@/lib/supabaseClient";

let cachedSession = null;
let cachedSessionAt = 0;
let pendingSession = null;
const pendingReads = new Map();

async function getCachedSession() {
  const now = Date.now();
  const expiresAt = cachedSession?.expires_at ? cachedSession.expires_at * 1000 : 0;
  const cacheValid = cachedSession
    && now - cachedSessionAt < 30_000
    && (!expiresAt || expiresAt - now > 60_000);

  if (cacheValid) return cachedSession;
  if (pendingSession) return pendingSession;

  pendingSession = supabase.auth.getSession()
    .then(({ data }) => {
      cachedSession = data?.session || null;
      cachedSessionAt = Date.now();
      return cachedSession;
    })
    .finally(() => {
      pendingSession = null;
    });

  return pendingSession;
}

supabase.auth.onAuthStateChange((_event, session) => {
  pendingReads.clear();
  cachedSession = session || null;
  cachedSessionAt = Date.now();
});

export async function authFetch(input, init = {}) {
  const session = await getCachedSession();

  const headers = new Headers(init.headers || {});

  if (session?.access_token) {
    headers.set("Authorization", `Bearer ${session.access_token}`);
  }

  const options = {
    ...init,
    headers,
    credentials: "include",
  };
  const method = String(init.method || (input instanceof Request ? input.method : "GET")).toUpperCase();
  if (method !== "GET" && method !== "HEAD") {
    pendingReads.clear();
    try {
      return await fetch(input, options);
    } finally {
      pendingReads.clear();
    }
  }
  // Share only concurrent, simple reads. Never cache a completed response or share
  // an AbortSignal: each caller must retain independent cancellation semantics.
  const canShare = typeof input === "string" && method === "GET" && !init.signal
    && Object.keys(init).every((key) => ["method", "headers", "cache", "credentials"].includes(key));
  if (!canShare) return fetch(input, options);
  const key = JSON.stringify([input, [...headers.entries()], init.cache || "default"]);
  let pending = pendingReads.get(key);
  if (!pending) {
    pending = fetch(input, options).finally(() => {
      if (pendingReads.get(key) === pending) pendingReads.delete(key);
    });
    pendingReads.set(key, pending);
  }
  return (await pending).clone();
}
