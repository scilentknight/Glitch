"use client";

import { useId, useMemo, useState } from "react";
import { Check, ChevronDown, Search } from "lucide-react";
import { getCountries, getCountryCallingCode } from "libphonenumber-js/max";
import { Overlay, Errors } from "./Controls";
import s from "./commerce.module.css";

const countries = getCountries()
  .map((iso) => ({
    iso,
    code: `+${getCountryCallingCode(iso)}`,
    label: new Intl.DisplayNames(["en"], { type: "region" }).of(iso) || iso,
  }))
  .sort((a, b) => a.label.localeCompare(b.label) || a.code.localeCompare(b.code));

/** Flag emoji from ISO 3166-1 alpha-2 (presentation only). @param {string} iso */
function flag(iso) {
  return [...iso.toUpperCase()].map((c) => String.fromCodePoint(127397 + c.charCodeAt(0))).join("");
}

/**
 * Country dial-code picker + national number. Stores code and number separately.
 * @param {{countryCode:string,number:string,onChange:Function,errors?:object,disabled?:boolean}} props
 */
export default function PhoneField({ countryCode = "+977", number = "", onChange, errors = {}, disabled }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const id = useId();
  const current = countries.find((c) => c.code === countryCode) || countries.find((c) => c.iso === "NP");
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return countries;
    return countries.filter(
      (c) => c.label.toLowerCase().includes(q) || c.code.includes(q) || c.iso.toLowerCase().includes(q),
    );
  }, [query]);
  return (
    <div className={s.fields} style={{ gridTemplateColumns: "minmax(7.5rem,auto) minmax(0,1fr)" }}>
      <div className={s.field}>
        <span id={`${id}-cc`}>Country</span>
        <button
          type="button"
          className={`${s.btn} ${s.selector}`}
          disabled={disabled}
          aria-labelledby={`${id}-cc ${id}-cc-value`}
          aria-invalid={Boolean(errors.countryCode?.length)}
          aria-haspopup="dialog"
          onClick={() => {
            setQuery("");
            setOpen(true);
          }}
        >
          <span id={`${id}-cc-value`}>
            {current ? `${flag(current.iso)} ${current.code}` : countryCode}
          </span>
          <ChevronDown size={16} />
        </button>
        <Errors messages={errors.countryCode} />
      </div>
      <label className={s.field} htmlFor={`${id}-num`}>
        Phone number
        <input
          id={`${id}-num`}
          inputMode="tel"
          autoComplete="tel-national"
          disabled={disabled}
          value={number}
          aria-invalid={Boolean(errors.number?.length)}
          onChange={(e) => onChange({ countryCode, number: e.target.value.replace(/[^\d]/g, "") })}
        />
        <Errors messages={errors.number} />
      </label>
      {open && (
        <Overlay title="Select country code" onClose={() => setOpen(false)}>
          <label className={s.field}>
            <span>
              <Search size={16} aria-hidden="true" /> Search countries
            </span>
            <input autoFocus type="search" value={query} onChange={(e) => setQuery(e.target.value)} />
          </label>
          <div className={s.options} role="listbox">
            {filtered.map((row) => (
              <button
                type="button"
                className={s.option}
                key={`${row.iso}-${row.code}`}
                aria-pressed={row.code === countryCode}
                onClick={() => {
                  onChange({ countryCode: row.code, number });
                  setOpen(false);
                }}
              >
                <span>
                  {flag(row.iso)} {row.label} <small>{row.code}</small>
                </span>
                {row.code === countryCode && <Check size={18} />}
              </button>
            ))}
            {!filtered.length && <p>No matching countries.</p>}
          </div>
        </Overlay>
      )}
    </div>
  );
}
