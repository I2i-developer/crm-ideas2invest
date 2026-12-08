export const IDLE_TIMEOUT_MS = 60 * 60 * 1000;

export function idleSessionKey(session) {
  if (!session?.user?.id) return null;
  let loginId = session.user.last_sign_in_at || "current";
  try {
    const payload = session.access_token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    loginId = JSON.parse(atob(payload)).session_id || loginId;
  } catch { /* Older/test tokens can use the login timestamp instead. */ }
  return `crm:idle:${session.user.id}:${loginId}`;
}

export function startIdleMonitor({ key, onTimeout, target = window, doc = document, now = Date.now }) {
  let stopped = false;
  let lastActivity = now();
  let lastWrite = 0;
  function read() {
    try {
      const raw = target.localStorage.getItem(key);
      const value = raw === null ? NaN : Number(raw);
      return Number.isFinite(value) && value >= 0 && value <= now() ? value : null;
    } catch { return null; }
  }
  function write() {
    try { target.localStorage.setItem(key, String(lastActivity)); } catch { /* In-memory fallback for blocked storage. */ }
    lastWrite = now();
  }
  const saved = read();
  if (saved !== null) lastActivity = saved;
  else write();

  function check() {
    if (stopped) return false;
    lastActivity = Math.max(lastActivity, read() ?? lastActivity);
    if (now() - lastActivity < IDLE_TIMEOUT_MS) return true;
    stop();
    onTimeout();
    return false;
  }
  function activity(event) {
    if (event.isTrusted === false || doc.visibilityState === "hidden" || !check()) return;
    lastActivity = now();
    if (now() - lastWrite >= 1000) write();
  }
  function storage(event) { if (event.key === key || event.key === null) check(); }
  function visibility() { if (doc.visibilityState === "visible") check(); }
  const events = ["pointerdown", "pointermove", "keydown", "scroll", "touchstart", "input"];
  // Capture scroll/input from nested overlays as well as the main page.
  events.forEach((event) => target.addEventListener(event, activity, { passive: true, capture: true }));
  target.addEventListener("storage", storage);
  target.addEventListener("focus", check);
  target.addEventListener("pageshow", check);
  doc.addEventListener("visibilitychange", visibility);
  const timer = target.setInterval(() => { if (check() && lastActivity > lastWrite) write(); }, 1000);
  function stop() {
    if (stopped) return;
    stopped = true;
    target.clearInterval(timer);
    events.forEach((event) => target.removeEventListener(event, activity, true));
    target.removeEventListener("storage", storage);
    target.removeEventListener("focus", check);
    target.removeEventListener("pageshow", check);
    doc.removeEventListener("visibilitychange", visibility);
  }
  check();
  return stop;
}
