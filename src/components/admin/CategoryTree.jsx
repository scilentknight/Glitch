"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, FolderTree, ImageOff, Pencil, Search, Trash2 } from "lucide-react";
import { notify, request } from "@/components/commerce/client";
import { date } from "@/lib/admin/directory";
import { Badge } from "./Panel";

const KEY = "glitch:ops:collapsed-categories";
const safeUrl = (u) => typeof u === "string" && /^\/(?![\\/])[^\\\s]*$/.test(u);

/** Expandable category hierarchy; rows arrive depth-first with depth and child counts. */
export default function CategoryTree({ rows }) {
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(() => new Set()),
    [q, setQ] = useState(""),
    [confirm, setConfirm] = useState(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  // Restore the operator's open/closed branches after a refresh or an edit.
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) || "[]");
      if (Array.isArray(saved)) setCollapsed(new Set(saved.filter(Number.isInteger)));
    } catch {}
  }, []);
  function persist(next) {
    setCollapsed(next);
    try {
      localStorage.setItem(KEY, JSON.stringify([...next]));
    } catch {}
  }
  const byId = useMemo(() => new Map(rows.map((r) => [r.id, r])), [rows]);
  const chain = useCallback(
    (r) => {
      const out = [];
      for (let p = byId.get(r.parentId); p && !out.includes(p.id); p = byId.get(p.parentId))
        out.push(p.id);
      return out;
    },
    [byId],
  );
  const term = q.trim().toLowerCase();
  const matches = useMemo(() => {
    if (!term) return null;
    const keep = new Set();
    for (const r of rows)
      if (`${r.name} ${r.code || ""} ${r.slug}`.toLowerCase().includes(term)) {
        keep.add(r.id);
        for (const a of chain(r)) keep.add(a);
      }
    return keep;
  }, [rows, term, chain]);
  const shown = rows.filter((r) =>
    matches ? matches.has(r.id) : !chain(r).some((a) => collapsed.has(a)),
  );
  const parents = rows.filter((r) => r.childCount);
  function toggle(id) {
    const next = new Set(collapsed);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    persist(next);
  }
  async function remove() {
    setBusy(true);
    setError("");
    try {
      await request(`admin/categories/${confirm.id}`, "DELETE");
      notify("Category deleted.");
      setConfirm(null);
      router.refresh();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="ops-card">
      <div className="ops-cardhead">
        <div>
          <p className="ops-label">Records / category tree</p>
          <h2>Categories</h2>
        </div>
        <span className="ops-count">{rows.length.toLocaleString("en")} categories</span>
      </div>
      <div className="ops-filters">
        <label className="ops-search">
          Search
          <div>
            <Search size={16} />
            <input
              value={q}
              maxLength={120}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search name, code or slug…"
            />
          </div>
        </label>
        <div className="ops-actions">
          <button type="button" className="ops-btn" onClick={() => persist(new Set())}>
            Expand all
          </button>
          <button
            type="button"
            className="ops-btn"
            onClick={() => persist(new Set(parents.map((r) => r.id)))}
          >
            Collapse all
          </button>
        </div>
      </div>
      {error && (
        <div className="ops-notice" role="alert">
          <div>{error}</div>
        </div>
      )}
      {confirm && (
        <div className="ops-notice" role="alertdialog" aria-label="Confirm deletion">
          <div>
            <b>
              {confirm.childCount
                ? `“${confirm.name}” has ${confirm.childCount} subcategories. Move or delete them first.`
                : confirm._count.products
                  ? `“${confirm.name}” still holds ${confirm._count.products} product(s). Move them first, or hide the category.`
                  : `Permanently delete “${confirm.name}”?`}
            </b>
            <div className="ops-actions">
              {!confirm.childCount && !confirm._count.products && (
                <button className="ops-btn ops-danger" type="button" disabled={busy} onClick={remove}>
                  Confirm deletion
                </button>
              )}
              <button className="ops-btn" type="button" onClick={() => setConfirm(null)}>
                {confirm.childCount || confirm._count.products ? "Close" : "Keep category"}
              </button>
            </div>
          </div>
        </div>
      )}
      {shown.length ? (
        <div className="ops-scroll" tabIndex={0} role="region" aria-label="Category tree">
          <table className="ops-tree" role="treegrid">
            <thead>
              <tr>
                <th>Image</th>
                <th>Category</th>
                <th>Parent category</th>
                <th>Status</th>
                <th>Created</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => {
                const open = !collapsed.has(r.id) || Boolean(matches);
                return (
                  <tr
                    key={r.id}
                    aria-level={r.depth + 1}
                    aria-expanded={r.childCount ? open : undefined}
                  >
                    <td data-label="Image">
                      {safeUrl(r.image) ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img className="ops-thumb" src={r.image} alt="" loading="lazy" />
                      ) : (
                        <span className="ops-thumb ops-thumb-empty" aria-label="No image">
                          <ImageOff size={16} />
                        </span>
                      )}
                    </td>
                    <td data-label="Category">
                      <div className="ops-tree-name" style={{ "--depth": r.depth }}>
                        {r.childCount ? (
                          <button
                            type="button"
                            className="ops-tree-toggle"
                            aria-label={`${open ? "Collapse" : "Expand"} ${r.name}`}
                            aria-expanded={open}
                            disabled={Boolean(matches)}
                            onClick={() => toggle(r.id)}
                          >
                            <ChevronDown size={15} data-open={open} />
                          </button>
                        ) : (
                          <span className="ops-tree-leaf" aria-hidden>
                            –
                          </span>
                        )}
                        <div className="ops-cell">
                          <b>{r.name}</b>
                          <small>{r.code || "—"}</small>
                        </div>
                      </div>
                    </td>
                    <td data-label="Parent">{r.parent?.name || <small>Root category</small>}</td>
                    <td data-label="Status">
                      <Badge value={r.visible ? "VISIBLE" : "HIDDEN"} />
                    </td>
                    <td data-label="Created">{date(r.createdAt)}</td>
                    <td>
                      <div className="ops-actions">
                        <Link className="ops-btn" href={`/admin/categories/${r.id}`}>
                          <Pencil size={14} /> Edit
                        </Link>
                        <button
                          type="button"
                          className="ops-btn ops-danger"
                          aria-label={`Delete ${r.name}`}
                          onClick={() => {
                            setError("");
                            setConfirm(r);
                          }}
                        >
                          <Trash2 size={14} /> Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="ops-empty">
          <FolderTree size={18} />{" "}
          {rows.length ? "No categories match this search." : "No categories yet. Create a root category to begin."}
        </p>
      )}
    </section>
  );
}
