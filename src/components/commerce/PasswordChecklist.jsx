"use client";

import { Check, Circle } from "lucide-react";
import { passwordRules } from "@/lib/validation/formValidation";
import s from "./commerce.module.css";

/** Live password policy checklist while typing. @param {{password:string}} props */
export default function PasswordChecklist({ password = "" }) {
  return (
    <ul className={s.dataList} aria-live="polite">
      {passwordRules.map((rule) => {
        const ok = rule.test(password);
        return (
          <li key={rule.message} className={s.line} style={{ border: "none", padding: 0 }}>
            {ok ? <Check size={16} color="#00ff88" aria-hidden="true" /> : <Circle size={16} color="#8a8a8a" aria-hidden="true" />}
            <span className={ok ? undefined : s.muted}>{rule.message.replace(/^Password /, "")}</span>
          </li>
        );
      })}
    </ul>
  );
}
