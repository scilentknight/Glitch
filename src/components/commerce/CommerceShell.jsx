"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import AuthPanel from "./AuthPanel";
import CartDrawer from "./CartDrawer";
import { shouldSync, syncBag } from "./bag";
import s from "./commerce.module.css";

/**
 * Global commerce mount: bag sync, auth/cart drawers, and toast notices.
 * Store chrome opens panels via `glitch:auth` and `glitch:cart` events.
 */
/** Only same-site relative paths are allowed as post-sign-in destinations. */
function safeNext(value) {
  return typeof value === "string" && /^\/(?![/\\])/.test(value) ? value : null;
}

export default function CommerceShell() {
  const pathname = usePathname();
  const hidden = pathname?.startsWith("/admin") || pathname?.startsWith("/api-docs");
  const [auth, setAuth] = useState(null);
  const [cart, setCart] = useState(false);
  const [toast, setToast] = useState("");

  useEffect(() => {
    syncBag().catch(() => {});
    const onStorage = (event) => {
      if (shouldSync(event.key)) syncBag().catch(() => {});
    };
    const onAuth = (event) => setAuth({ mode: event.detail?.mode || "login", prefill: event.detail || {} });
    const onCart = () => setCart(true);
    const onNotice = (event) => {
      setToast(String(event.detail || ""));
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener("glitch:auth", onAuth);
    window.addEventListener("glitch:cart", onCart);
    window.addEventListener("glitch:notice", onNotice);
    // Middleware redirects protected pages to `/?auth=login&next=/admin`.
    const params = new URLSearchParams(window.location.search);
    const requested = params.get("auth");
    if (requested === "login" || requested === "register") {
      const next = safeNext(params.get("next"));
      setAuth({ mode: requested, prefill: next ? { next } : {} });
      params.delete("auth");
      params.delete("next");
      const query = params.toString();
      window.history.replaceState(window.history.state, "", window.location.pathname + (query ? `?${query}` : "") + window.location.hash);
    }
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("glitch:auth", onAuth);
      window.removeEventListener("glitch:cart", onCart);
      window.removeEventListener("glitch:notice", onNotice);
    };
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const id = setTimeout(() => setToast(""), 4200);
    return () => clearTimeout(id);
  }, [toast]);

  if (hidden) return null;

  return (
    <>
      {auth && (
        <AuthPanel
          mode={auth.mode}
          prefill={auth.prefill}
          onClose={() => setAuth(null)}
          onMode={(mode, extra = {}) => setAuth({ mode, prefill: { ...auth.prefill, ...extra } })}
        />
      )}
      {cart && <CartDrawer onClose={() => setCart(false)} />}
      {toast ? (
        <div className={s.toast} role="status" aria-live="polite">
          {toast}
        </div>
      ) : null}
    </>
  );
}
