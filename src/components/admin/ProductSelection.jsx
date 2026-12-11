"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useId, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, LoaderCircle, Save, X } from "lucide-react";
import { notify, request } from "@/components/commerce/client";

const Selection = createContext(null);
const useSelection = () => useContext(Selection);

/** Row selection for one page of the product table. The parent keys this component by the
 * page's product IDs, so paging or filtering starts a fresh, empty selection. */
export function SelectionScope({ ids, sections, children }) {
  const [selected, setSelected] = useState(() => new Set());
  const value = useMemo(
    () => ({
      ids,
      sections,
      selected,
      toggle: (id, on) =>
        setSelected((current) => {
          const next = new Set(current);
          if (on) next.add(id);
          else next.delete(id);
          return next;
        }),
      setAll: (on) => setSelected(on ? new Set(ids) : new Set()),
      clear: () => setSelected(new Set()),
    }),
    [ids, sections, selected],
  );
  return <Selection.Provider value={value}>{children}</Selection.Provider>;
}

export function SelectAll() {
  const { ids, selected, setAll } = useSelection();
  const box = useRef(null);
  const count = ids.filter((id) => selected.has(id)).length;
  const all = ids.length > 0 && count === ids.length;
  useEffect(() => {
    if (box.current) box.current.indeterminate = count > 0 && !all;
  }, [count, all]);
  return (
    <input
      ref={box}
      type="checkbox"
      className="ops-rowcheck"
      checked={all}
      disabled={!ids.length}
      onChange={(e) => setAll(e.target.checked)}
      aria-label={all ? "Deselect all products on this page" : "Select all products on this page"}
    />
  );
}

export function RowCheck({ id, name }) {
  const { selected, toggle } = useSelection();
  return (
    <input
      type="checkbox"
      className="ops-rowcheck"
      checked={selected.has(id)}
      onChange={(e) => toggle(id, e.target.checked)}
      aria-label={`Select ${name}`}
    />
  );
}

/** Checkbox multi-select of homepage sections; stays open while options are toggled. */
function SectionPicker({ options, value, onChange, disabled }) {
  const [open, setOpen] = useState(false);
  const root = useRef(null);
  const listId = useId();
  useEffect(() => {
    if (!open) return;
    const away = (e) => {
      if (!root.current?.contains(e.target)) setOpen(false);
    };
    const escape = (e) => {
      if (e.key === "Escape") {
        setOpen(false);
        root.current?.querySelector("button")?.focus();
      }
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  const chosen = options.filter((o) => value.includes(o.id));
  return (
    <div className="ops-multi" ref={root}>
      <button
        type="button"
        className="ops-multi-button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        title={chosen.map((o) => o.value).join(", ") || undefined}
      >
        <span data-empty={!chosen.length || undefined}>
          {chosen.length ? chosen.map((o) => o.value).join(", ") : "Select product sections"}
        </span>
        <ChevronDown size={15} className="ops-rotate" data-open={open} aria-hidden="true" />
      </button>
      {open && (
        <div className="ops-multi-pop">
          <ul id={listId} role="listbox" aria-multiselectable="true" aria-label="Product sections">
            {options.map((o) => {
              const on = value.includes(o.id);
              return (
                <li key={o.id} role="option" aria-selected={on}>
                  <label>
                    <input
                      type="checkbox"
                      checked={on}
                      onChange={() =>
                        onChange(on ? value.filter((id) => id !== o.id) : [...value, o.id])
                      }
                    />
                    <span>{o.value}</span>
                    <small>{o.products} placed</small>
                  </label>
                </li>
              );
            })}
          </ul>
          <div className="ops-multi-foot">
            <button
              type="button"
              className="ops-link"
              onClick={() => onChange([])}
              disabled={!value.length}
            >
              <X size={13} /> Clear selection
            </button>
            <button type="button" className="ops-link" onClick={() => setOpen(false)}>
              <Check size={13} /> Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Appears beside Apply / Reset once at least one product is selected. */
export function BulkToolbar() {
  const { ids, sections, selected, clear } = useSelection();
  const router = useRouter();
  const [values, setValues] = useState([]);
  const [busy, setBusy] = useState("");
  const chosen = ids.filter((id) => selected.has(id));
  if (!chosen.length) return null;
  const names = (sections?.values || [])
    .filter((v) => values.includes(v.id))
    .map((v) => v.value)
    .join(", ");
  async function run(mode) {
    if (!chosen.length || !values.length) return;
    if (
      mode === "remove" &&
      !window.confirm(
        `Remove ${chosen.length} product(s) from ${names}? Their other sections are kept.`,
      )
    )
      return;
    setBusy(mode);
    try {
      const result = await request("admin/product-sections", mode === "add" ? "POST" : "DELETE", {
        productIds: chosen,
        valueIds: values,
      });
      notify(
        mode === "add"
          ? `Placed ${result.products} product(s) in ${names}.${result.unchanged ? ` ${result.unchanged} placement(s) already existed.` : ""}`
          : `Removed ${result.changed} placement(s) from ${names}.`,
      );
      clear();
      setValues([]);
      router.refresh();
    } catch (e) {
      // Keep the selection so the admin can retry.
      notify(e.message || "Unable to update product sections.");
    } finally {
      setBusy("");
    }
  }
  return (
    <div className="ops-bulk" role="group" aria-label="Bulk actions for selected products">
      <span className="ops-bulk-count" aria-live="polite">
        {chosen.length} selected
      </span>
      {sections?.values.length ? (
        <>
          <SectionPicker
            options={sections.values}
            value={values}
            onChange={setValues}
            disabled={!!busy}
          />
          <button
            type="button"
            className="ops-btn ops-primary"
            disabled={!values.length || !!busy}
            onClick={() => run("add")}
          >
            {busy === "add" ? <LoaderCircle size={15} className="ops-spin" /> : <Save size={15} />}
            {busy === "add" ? "Saving…" : "Save"}
          </button>
          <button
            type="button"
            className="ops-btn"
            disabled={!values.length || !!busy}
            onClick={() => run("remove")}
            title="Remove the selected products from the chosen sections"
          >
            {busy === "remove" ? "Removing…" : "Remove from sections"}
          </button>
        </>
      ) : (
        <span className="ops-bulk-empty">
          {sections
            ? `“${sections.name}” has no values yet.`
            : "No “Product Section” attribute exists yet."}{" "}
          <Link href="/admin/attributes">Create homepage sections under Attributes</Link>
        </span>
      )}
    </div>
  );
}
