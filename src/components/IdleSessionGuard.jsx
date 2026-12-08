"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { LogOut } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { idleSessionKey, startIdleMonitor } from "@/lib/auth/idleSession";

export default function IdleSessionGuard() {
  const [expired, setExpired] = useState(false);
  const [error, setError] = useState(false);
  const signingOut = useRef(false);
  const overlay = useRef(null);
  const logout = useCallback(async () => {
    if (signingOut.current) return;
    signingOut.current = true;
    setError(false);
    try {
      // Expire this browser's login, not the user's other devices.
      const result = await supabase.auth.signOut({ scope: "local" });
      if (result.error) throw result.error;
      try { window.sessionStorage.removeItem("crm_usage_session_key"); } catch { /* Storage may be disabled. */ }
      window.location.replace("/login?reason=inactivity");
    } catch {
      signingOut.current = false;
      setError(true);
    }
  }, []);

  useEffect(() => {
    let disposed = false;
    let revision = 0;
    let currentKey = null;
    let stop = () => {};
    let logoutTimer;
    function synchronize(session) {
      if (disposed) return;
      const key = idleSessionKey(session);
      if (key === currentKey) return; // Token refresh is not user activity.
      stop();
      currentKey = key;
      if (!key) return;
      stop = startIdleMonitor({ key, onTimeout: () => {
        setExpired(true);
        // Supabase auth callbacks must finish before another auth operation runs.
        logoutTimer = window.setTimeout(logout, 0);
      } });
    }
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      revision += 1;
      const wasSignedIn = Boolean(currentKey);
      synchronize(session);
      if (event === "SIGNED_OUT" && wasSignedIn) {
        try { window.sessionStorage.removeItem("crm_usage_session_key"); } catch { /* Storage may be disabled. */ }
        window.location.replace("/login");
      }
    });
    const initialRevision = revision;
    supabase.auth.getSession().then(({ data }) => {
      if (revision === initialRevision) synchronize(data.session);
    }).catch(() => {});
    return () => {
      disposed = true;
      stop();
      window.clearTimeout(logoutTimer);
      subscription.unsubscribe();
    };
  }, [logout]);

  useEffect(() => {
    if (!expired || !overlay.current) return;
    const siblings = [...document.body.children].filter((element) => !element.contains(overlay.current));
    const previous = siblings.map((element) => element.inert);
    siblings.forEach((element) => { element.inert = true; });
    overlay.current.focus();
    return () => siblings.forEach((element, index) => { element.inert = previous[index]; });
  }, [expired]);

  if (!expired) return null;
  return (
    <div ref={overlay} tabIndex={-1} role="alertdialog" aria-modal="true" aria-labelledby="idle-session-title" className="fixed inset-0 z-[2147483647] flex items-center justify-center bg-white p-6 text-slate-900 dark:bg-gray-950 dark:text-gray-100">
      <div className="max-w-sm text-center">
        <LogOut className="mx-auto mb-4 text-blue-600 dark:text-blue-400" size={32} />
        <h2 id="idle-session-title" className="text-xl font-semibold">Session timed out</h2>
        <p className="mt-3 text-sm text-slate-600 dark:text-gray-300">You have been inactive for one hour. Please sign in again.</p>
        {error ? <button type="button" autoFocus onClick={logout} className="mt-5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">Retry sign out</button>
          : <p className="mt-4 text-sm text-slate-600 dark:text-gray-300">Signing out...</p>}
      </div>
    </div>
  );
}
