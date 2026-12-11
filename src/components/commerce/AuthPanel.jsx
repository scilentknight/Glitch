"use client";

import { useEffect, useState } from "react";
import { capitalizeName, formValidation, validateEmail } from "@/lib/validation/formValidation";
import { Overlay, Summary, Field, Errors } from "./Controls";
import { request, notify } from "./client";
import { syncBag } from "./bag";
import PhoneField from "./PhoneField";
import OtpBoxes from "./OtpBoxes";
import PasswordChecklist from "./PasswordChecklist";
import s from "./commerce.module.css";

const titles = {
  login: "Sign in",
  register: "Create account",
  verify: "Verify email",
  forgot: "Reset password",
  reset: "Choose a new password",
};

/**
 * Auth bottom-sheet / modal driven by CommerceShell.
 * @param {{mode:string,prefill?:object,onClose:Function,onMode:(mode:string,extra?:object)=>void}} props
 */
export default function AuthPanel({ mode, prefill = {}, onClose, onMode }) {
  const [form, setForm] = useState({
    firstName: "",
    lastName: "",
    email: prefill.email || "",
    identifier: prefill.identifier || prefill.email || "",
    countryCode: "+977",
    number: "",
    password: "",
    confirmPassword: "",
    code: "",
  });
  const [errors, setErrors] = useState({});
  const [summary, setSummary] = useState(null);
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const set = (part) => setForm((prev) => ({ ...prev, ...part }));

  useEffect(() => {
    if (!cooldown) return undefined;
    const id = setInterval(() => setCooldown((n) => Math.max(0, n - 1)), 1000);
    return () => clearInterval(id);
  }, [cooldown]);

  useEffect(() => {
    setErrors({});
    setSummary(null);
    if (prefill.email) set({ email: prefill.email, identifier: prefill.email });
  }, [mode, prefill.email]);

  function fail(result) {
    setErrors(result.errors || {});
    setSummary(result);
  }

  async function run(path, body, check) {
    if (check && !check.valid) {
      fail(check);
      return;
    }
    setBusy(true);
    setSummary(null);
    setErrors({});
    try {
      const data = await request(`auth/${path}`, "POST", body);
      if (data.verificationRequired) {
        setCooldown(data.resendSeconds || 30);
        onMode("verify", { email: data.email });
        notify("Check your email for a verification code.");
        return;
      }
      if (path === "forgot") {
        setCooldown(data.resendSeconds || 30);
        onMode("reset", { email: body.email });
        notify(data.message || "If eligible, a code was emailed.");
        return;
      }
      await syncBag();
      notify(path === "register" ? "Welcome to GLITCH." : path === "reset" ? "Password updated." : "Signed in.");
      const next = typeof prefill.next === "string" && /^\/(?![/\\])/.test(prefill.next) ? prefill.next : null;
      if (next) {
        window.location.assign(next);
        return;
      }
      onClose();
    } catch (error) {
      if (error.status === 422 || error.errors) fail(error);
      else {
        setSummary({ summary: [error.message] });
        notify(error.message);
      }
      if (error.status === 429 && /resend|cooldown/i.test(error.message)) setCooldown((n) => n || 30);
    } finally {
      setBusy(false);
    }
  }

  async function resend(purpose = "VERIFY") {
    if (cooldown || busy) return;
    setBusy(true);
    try {
      const data = await request("auth/resend", "POST", { email: form.email, purpose });
      setCooldown(data.resendSeconds || 30);
      notify(data.message || "Code sent.");
    } catch (error) {
      setSummary({ summary: [error.message] });
      if (error.status === 429) setCooldown((n) => n || 30);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Overlay title={titles[mode] || "Account"} onClose={onClose}>
      <Summary result={summary} />
      {mode === "login" && (
        <form
          className={s.stack}
          onSubmit={(e) => {
            e.preventDefault();
            run("login", { identifier: form.identifier, password: form.password }, formValidation.login.validate(form));
          }}
        >
          <Field
            label="Email or phone"
            autoComplete="username"
            value={form.identifier}
            error={errors.identifier}
            onChange={(e) => set({ identifier: e.target.value })}
          />
          <Field
            label="Password"
            type="password"
            autoComplete="current-password"
            value={form.password}
            error={errors.password}
            onChange={(e) => set({ password: e.target.value })}
          />
          <button className={`${s.primary} ${s.wide}`} disabled={busy} type="submit">
            {busy ? "Signing in…" : "Sign in"}
          </button>
          <div className={s.actions}>
            <button type="button" className={s.btn} onClick={() => onMode("register")}>
              Create account
            </button>
            <button type="button" className={s.btn} onClick={() => onMode("forgot")}>
              Forgot password
            </button>
          </div>
        </form>
      )}
      {mode === "register" && (
        <form
          className={s.stack}
          onSubmit={(e) => {
            e.preventDefault();
            run("register", form, formValidation.register.validate(form));
          }}
        >
          <div className={s.fields}>
            <Field
              label="First name"
              autoComplete="given-name"
              value={form.firstName}
              error={errors.firstName}
              onChange={(e) => set({ firstName: e.target.value })}
              onBlur={(e) => set({ firstName: capitalizeName(e.target.value) })}
            />
            <Field
              label="Last name"
              autoComplete="family-name"
              value={form.lastName}
              error={errors.lastName}
              onChange={(e) => set({ lastName: e.target.value })}
              onBlur={(e) => set({ lastName: capitalizeName(e.target.value) })}
            />
          </div>
          <Field
            label="Email"
            type="email"
            autoComplete="email"
            value={form.email}
            error={errors.email}
            onChange={(e) => set({ email: e.target.value })}
          />
          <PhoneField
            countryCode={form.countryCode}
            number={form.number}
            errors={errors}
            onChange={(phone) => set(phone)}
          />
          <Field
            label="Password"
            type="password"
            autoComplete="new-password"
            value={form.password}
            error={errors.password}
            onChange={(e) => set({ password: e.target.value })}
          />
          <PasswordChecklist password={form.password} />
          <Field
            label="Confirm password"
            type="password"
            autoComplete="new-password"
            value={form.confirmPassword}
            error={errors.confirmPassword}
            onChange={(e) => set({ confirmPassword: e.target.value })}
          />
          <button className={`${s.primary} ${s.wide}`} disabled={busy} type="submit">
            {busy ? "Creating…" : "Create account"}
          </button>
          <button type="button" className={s.btn} onClick={() => onMode("login")}>
            Already have an account?
          </button>
        </form>
      )}
      {mode === "verify" && (
        <form
          className={s.stack}
          onSubmit={(e) => {
            e.preventDefault();
            run("verify", { email: form.email, code: form.code });
          }}
        >
          <p className={s.muted}>Enter the 6-digit code emailed to {form.email || "your inbox"}.</p>
          <OtpBoxes value={form.code} onChange={(code) => set({ code })} error={errors.code} disabled={busy} />
          <button className={`${s.primary} ${s.wide}`} disabled={busy || form.code.length !== 6} type="submit">
            {busy ? "Verifying…" : "Verify and continue"}
          </button>
          <button type="button" className={s.btn} disabled={busy || cooldown > 0} onClick={() => resend("VERIFY")}>
            {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend code"}
          </button>
        </form>
      )}
      {mode === "forgot" && (
        <form
          className={s.stack}
          onSubmit={(e) => {
            e.preventDefault();
            const emailErrors = validateEmail(form.email);
            run(
              "forgot",
              { email: form.email.trim().toLowerCase() },
              { valid: !emailErrors.length, errors: { email: emailErrors }, summary: emailErrors },
            );
          }}
        >
          <Field
            label="Account email"
            type="email"
            autoComplete="email"
            value={form.email}
            error={errors.email}
            onChange={(e) => set({ email: e.target.value })}
          />
          <button className={`${s.primary} ${s.wide}`} disabled={busy} type="submit">
            {busy ? "Sending…" : "Email a reset code"}
          </button>
          <button type="button" className={s.btn} onClick={() => onMode("login")}>
            Back to sign in
          </button>
        </form>
      )}
      {mode === "reset" && (
        <form
          className={s.stack}
          onSubmit={(e) => {
            e.preventDefault();
            run(
              "reset",
              { email: form.email, code: form.code, password: form.password, confirmPassword: form.confirmPassword },
              formValidation.reset.validate(form),
            );
          }}
        >
          <p className={s.muted}>Code sent to {form.email}. Choose a new password.</p>
          <OtpBoxes value={form.code} onChange={(code) => set({ code })} error={errors.code} disabled={busy} />
          <Field
            label="New password"
            type="password"
            autoComplete="new-password"
            value={form.password}
            error={errors.password}
            onChange={(e) => set({ password: e.target.value })}
          />
          <PasswordChecklist password={form.password} />
          <Field
            label="Confirm password"
            type="password"
            autoComplete="new-password"
            value={form.confirmPassword}
            error={errors.confirmPassword}
            onChange={(e) => set({ confirmPassword: e.target.value })}
          />
          <Errors messages={errors.email} />
          <button className={`${s.primary} ${s.wide}`} disabled={busy || form.code.length !== 6} type="submit">
            {busy ? "Updating…" : "Update password"}
          </button>
          <button type="button" className={s.btn} disabled={busy || cooldown > 0} onClick={() => resend("RESET")}>
            {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend code"}
          </button>
        </form>
      )}
    </Overlay>
  );
}
