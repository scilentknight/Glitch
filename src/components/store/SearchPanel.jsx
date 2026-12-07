"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowUpRight, Clock3, Layers3, Search, X } from "lucide-react";
import { Modal } from "@/components/ui/Primitives";

const key = "glitch:recent-searches";

export default function SearchPanel({ onClose }) {
  const [query, setQuery] = useState("");
  const [items, setItems] = useState([]);
  const [recent, setRecent] = useState([]);
  const [active, setActive] = useState(-1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const list = useRef(null);
  const router = useRouter();
  const term = query.trim();
  useEffect(() => {
    try {
      const values = JSON.parse(localStorage.getItem(key));
      if (Array.isArray(values)) setRecent(values.filter((v) => typeof v === "string").slice(0, 6));
    } catch {}
  }, []);
  useEffect(() => {
    setActive(-1);
    setError("");
    setItems([]);
    if (!term) {
      setBusy(false);
      return;
    }
    const abort = new AbortController();
    setBusy(true);
    const timer = setTimeout(async () => {
      try {
        const result = await fetch(`/api/v1/search?q=${encodeURIComponent(term)}`, {
          signal: abort.signal,
        });
        if (!result.ok) throw Error();
        const { products, categories } = await result.json();
        if (abort.signal.aborted) return;
        setItems([
          ...categories.map((c) => ({
            label: c.name,
            kind: "Category",
            url: `/shop?category=${encodeURIComponent(c.slug)}`,
          })),
          ...products
            .slice(0, 5)
            .map((p) => ({
              label: p.name,
              kind: "Product",
              url: `/products/${encodeURIComponent(p.slug)}`,
            })),
        ]);
      } catch {
        if (!abort.signal.aborted) setError("Suggestions could not load.");
      } finally {
        if (!abort.signal.aborted) setBusy(false);
      }
    }, 220);
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [term]);
  function remember(next) {
    setRecent(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {}
  }
  function go(url, search = term) {
    if (search) remember([search, ...recent.filter((v) => v !== search)].slice(0, 6));
    router.push(url);
    onClose();
  }
  const entries = term
    ? items
    : recent.map((s) => ({ label: s, kind: "Recent", url: `/shop?q=${encodeURIComponent(s)}` }));
  function keyboard(event) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!entries.length) return;
      const next =
        event.key === "ArrowDown"
          ? (active + 1) % entries.length
          : active <= 0
            ? entries.length - 1
            : active - 1;
      setActive(next);
      list.current?.children[next]?.scrollIntoView({ block: "nearest" });
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (active >= 0 && entries[active]) go(entries[active].url, term || entries[active].label);
      else if (term) go(`/shop?q=${encodeURIComponent(term)}`);
    }
  }
  return (
    <Modal title="Search the catalog" open onClose={onClose}>
      <div className="search-field">
        <Search size={20} />
        <input
          type="search"
          autoFocus
          role="combobox"
          aria-label="Search products and categories"
          aria-expanded="true"
          aria-controls="store-search-results"
          aria-activedescendant={active < 0 ? undefined : `suggest-${active}`}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={keyboard}
          placeholder="Products, collections, keywords…"
          maxLength={100}
        />
      </div>
      <div className="search-meta">
        <span className="micro-label">{term ? "Matches" : "Recent searches"}</span>
        {!term && recent.length > 0 && (
          <button onClick={() => remember([])} aria-label="Clear recent searches">
            <X size={14} /> Clear
          </button>
        )}
      </div>
      <div aria-live="polite" className="search-status">
        {busy
          ? "Searching…"
          : error ||
            (!entries.length &&
              (term
                ? "No suggestions. Try another keyword."
                : "Your recent searches will appear here."))}
      </div>
      <div
        ref={list}
        role="listbox"
        aria-label="Search results"
        id="store-search-results"
        className="menu-list"
      >
        {entries.map((entry, i) => (
          <button
            key={entry.url}
            role="option"
            aria-selected={active === i}
            id={`suggest-${i}`}
            className={active === i ? "active" : ""}
            onClick={() => go(entry.url, term || entry.label)}
          >
            {entry.kind === "Category" ? (
              <Layers3 size={16} />
            ) : entry.kind === "Recent" ? (
              <Clock3 size={16} />
            ) : (
              <Search size={16} />
            )}
            <strong>{entry.label}</strong>
            <small>{entry.kind}</small>
          </button>
        ))}
      </div>
      {term && (
        <button
          className="g-button outline wide"
          onClick={() => go(`/shop?q=${encodeURIComponent(term)}`)}
        >
          View all results <ArrowUpRight size={17} />
        </button>
      )}
    </Modal>
  );
}
