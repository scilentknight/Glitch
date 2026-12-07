"use client";

import { useEffect, useRef } from "react";
import s from "./commerce.module.css";

/**
 * Six-digit OTP entry with paste and auto-advance.
 * @param {{value:string,onChange:(code:string)=>void,disabled?:boolean,error?:string[]}} props
 */
export default function OtpBoxes({ value = "", onChange, disabled, error }) {
  const digits = Array.from({ length: 6 }, (_, i) => value[i] || "");
  const refs = useRef([]);
  useEffect(() => {
    refs.current[0]?.focus();
  }, []);
  function write(next) {
    onChange(next.slice(0, 6).replace(/\D/g, ""));
  }
  function at(index, char) {
    const next = digits.map((d, i) => (i === index ? char : d)).join("");
    write(next);
    if (char && index < 5) refs.current[index + 1]?.focus();
  }
  return (
    <div className={s.stack}>
      <div className={s.stepper} role="group" aria-label="One-time code">
        {digits.map((digit, index) => (
          <input
            key={index}
            ref={(node) => {
              refs.current[index] = node;
            }}
            className={s.btn}
            style={{ width: 44, textAlign: "center", fontFamily: "var(--font-display), Orbitron, sans-serif" }}
            inputMode="numeric"
            autoComplete={index === 0 ? "one-time-code" : "off"}
            maxLength={1}
            disabled={disabled}
            aria-invalid={Boolean(error?.length)}
            value={digit}
            onChange={(e) => {
              const raw = e.target.value.replace(/\D/g, "");
              if (raw.length > 1) {
                write(raw);
                refs.current[Math.min(5, raw.length - 1)]?.focus();
                return;
              }
              at(index, raw.slice(-1));
            }}
            onKeyDown={(e) => {
              if (e.key === "Backspace" && !digits[index] && index > 0) {
                refs.current[index - 1]?.focus();
                at(index - 1, "");
              }
            }}
            onPaste={(e) => {
              e.preventDefault();
              write(e.clipboardData.getData("text"));
            }}
          />
        ))}
      </div>
      {error?.length ? <span className={s.error}>{error.join(" ")}</span> : null}
    </div>
  );
}
