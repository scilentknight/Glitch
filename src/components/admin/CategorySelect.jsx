"use client";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ChevronDown, Search, X } from "lucide-react";

/** Searchable tree picker. `rows` are depth-first with `depth` and `path` (ancestor names).
 * @param {{rows:object[], value:number|null, onChange:(id:number|null)=>void, exclude?:Set<number>,
 * allowRoot?:boolean, label:string, error?:string[], placeholder?:string}} props */
export default function CategorySelect({
  rows,
  value,
  onChange,
  exclude = new Set(),
  allowRoot = false,
  label,
  error,
  placeholder = "Select category",
  name,
}) {
  const [open, setOpen] = useState(false),
    [q, setQ] = useState(""),
    [active, setActive] = useState(0);
  const box = useRef(null),
    input = useRef(null),
    id = useId();
  const selected = rows.find((r) => r.id === Number(value));
  const term = q.trim().toLowerCase();
  const options = useMemo(() => {
    const list = rows
      .filter((r) => !term || [...r.path, r.name].join(" ").toLowerCase().includes(term))
      .map((r) => ({ ...r, disabled: exclude.has(r.id) }));
    return allowRoot && !term ? [{ id: null, name: "No parent — root category", depth: 0, path: [] }, ...list] : list;
  }, [rows, term, exclude, allowRoot]);
  useEffect(() => {
    if (!open) return;
    const close = (e) => {
      if (!box.current?.contains(e.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    requestAnimationFrame(() => input.current?.focus());
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);
  function choose(o) {
    if (!o || o.disabled) return;
    onChange(o.id);
    setOpen(false);
    setQ("");
  }
  function keys(e) {
    if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(0, Math.min(options.length - 1, i + (e.key === "ArrowDown" ? 1 : -1))));
    } else if (e.key === "Enter") {
      e.preventDefault();
      choose(options[active]);
    }
  }
  const display = selected
    ? [...selected.path, selected.name].join(" › ")
    : allowRoot && value == null
      ? "No parent — root category"
      : placeholder;
  return (
    <div className="ops-tree-select" ref={box}>
      <span className="ops-tree-select-label" id={`${id}-label`}>
        {label}
      </span>
      <button
        type="button"
        name={name}
        className="ops-tree-select-button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-labelledby={`${id}-label ${id}-value`}
        aria-invalid={!!error}
        onClick={() => {
          setActive(0);
          setOpen((o) => !o);
        }}
      >
        <span id={`${id}-value`} data-empty={!selected && !(allowRoot && value == null)}>
          {display}
        </span>
        <ChevronDown size={14} />
      </button>
      {open && (
        <div className="ops-tree-select-pop">
          <div className="ops-search">
            <div>
              <Search size={15} />
              <input
                ref={input}
                value={q}
                aria-label={`Search ${label.toLowerCase()}`}
                aria-controls={`${id}-list`}
                placeholder="Type to filter…"
                onChange={(e) => {
                  setQ(e.target.value);
                  setActive(0);
                }}
                onKeyDown={keys}
              />
              {q && (
                <button type="button" aria-label="Clear search" onClick={() => setQ("")}>
                  <X size={14} />
                </button>
              )}
            </div>
          </div>
          <ul role="listbox" id={`${id}-list`} aria-labelledby={`${id}-label`}>
            {options.length ? (
              options.map((o, i) => (
                <li
                  key={o.id ?? "root"}
                  role="option"
                  aria-selected={o.id === (value == null ? null : Number(value))}
                  aria-disabled={o.disabled || undefined}
                  data-active={i === active}
                  style={{ "--depth": term ? 0 : o.depth }}
                  onPointerEnter={() => setActive(i)}
                  onClick={() => choose(o)}
                >
                  {term && o.path.length > 0 && <small>{o.path.join(" › ")} › </small>}
                  {o.name}
                  {o.disabled && <small> (this category or its subcategory)</small>}
                </li>
              ))
            ) : (
              <li className="ops-tree-select-empty">No categories match.</li>
            )}
          </ul>
        </div>
      )}
      {error && <small className="ops-error">{error.join(" · ")}</small>}
    </div>
  );
}
