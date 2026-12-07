"use client";
import { useEffect, useState } from "react";
import { request } from "@/components/commerce/client";

/** Search all catalog pages without embedding the entire product catalog in the editor. */
export default function ProductPicker({ selected, onChange, initial = [] }) {
  const [q, setQ] = useState(""),
    [page, setPage] = useState(1),
    [data, setData] = useState(null),
    [error, setError] = useState("");
  const [labels, setLabels] = useState(() =>
    Object.fromEntries(initial.map((p) => [p.productId, p.product.name])),
  );
  useEffect(() => {
    let active = true;
    setData(null);
    setError("");
    const t = setTimeout(async () => {
      try {
        const r = await request(
          `admin/products?${new URLSearchParams({ q, page, pageSize: 8, sort: "name", dir: "asc" })}`,
        );
        if (active) {
          setData(r);
          setLabels((old) => ({
            ...old,
            ...Object.fromEntries(r.rows.map((x) => [x.id, x.name])),
          }));
        }
      } catch (e) {
        if (active) setError(e.message);
      }
    }, 180);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [q, page]);
  function toggle(id) {
    onChange(selected.includes(id) ? selected.filter((n) => n !== id) : [...selected, id]);
  }
  return (
    <section className="ops-subcard">
      <p className="ops-label">Drop lineup</p>
      <h3>Linked products ({selected.length})</h3>
      <div className="ops-chips">
        {selected.map((id) => (
          <button
            type="button"
            className="ops-btn"
            key={id}
            onClick={() => toggle(id)}
            aria-label={`Remove ${labels[id] || id}`}
          >
            {labels[id] || `#${id}`} ×
          </button>
        ))}
      </div>
      <label>
        Find a product
        <input
          value={q}
          maxLength={100}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
          placeholder="Search product names or SKUs"
        />
      </label>
      {data?.rows.map((r) => (
        <label key={r.id} className="ops-check">
          <input type="checkbox" checked={selected.includes(r.id)} onChange={() => toggle(r.id)} />
          {r.name} <small>{r.slug}</small>
        </label>
      ))}
      {!data && !error && <p role="status">Loading products…</p>}
      {data?.total === 0 && <p>No products found.</p>}
      {error && <p role="alert">{error}</p>}
      <div className="ops-actions">
        <button
          type="button"
          className="ops-btn"
          disabled={page <= 1}
          onClick={() => setPage((p) => p - 1)}
        >
          Previous
        </button>
        <button
          type="button"
          className="ops-btn"
          disabled={!data || page * 8 >= data.total}
          onClick={() => setPage((p) => p + 1)}
        >
          Next
        </button>
      </div>
    </section>
  );
}
