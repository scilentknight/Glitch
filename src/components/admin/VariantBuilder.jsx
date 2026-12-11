"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ChevronDown,
  ImagePlus,
  Images,
  Layers3,
  Plus,
  RefreshCcw,
  Search,
  Trash2,
  Wand2,
  X,
} from "lucide-react";
import { combinations, mergeVariants, optionKey, optionTitle } from "@/lib/variants";

const MAX = 250;
const isLocal = (u) => typeof u === "string" && /^\/(?![\\/])[^\\\s]*$/.test(u);
let seq = 0;
export const newKey = () => `new-${Date.now().toString(36)}-${++seq}`;

/** Build the attribute selection from the variants already on a product. */
function selectionFrom(variants) {
  const values = {};
  for (const v of variants)
    for (const o of v.options || []) (values[o.attributeId] ||= new Set()).add(o.valueId);
  return values;
}

/**
 * Attribute-driven variant editor. Variants are plain form rows:
 * {key,id?,updatedAt?,sku,amount,stock,lowStockThreshold,options,image,images}.
 */
export default function VariantBuilder({
  attributes,
  variants,
  onChange,
  upload,
  errors = {},
  productName = "",
  productCode = "",
}) {
  const catalog = useMemo(
    () =>
      new Map(
        attributes.map((a) => [a.id, { ...a, values: new Map(a.values.map((v) => [v.id, v])) }]),
      ),
    [attributes],
  );
  const [chosen, setChosen] = useState(() => selectionFrom(variants)),
    [open, setOpen] = useState(() => new Set()),
    [filter, setFilter] = useState(""),
    [bulk, setBulk] = useState({ amount: "", stock: "" }),
    [pending, setPending] = useState(null),
    [manual, setManual] = useState({});

  const selectedAttrs = attributes.filter((a) => chosen[a.id]);
  const groups = selectedAttrs.map((a) => ({
    attributeId: a.id,
    valueIds: a.values.filter((v) => chosen[a.id].has(v.id)).map((v) => v.id),
  }));
  const planned = combinations(groups);
  const plannedKeys = new Set(planned.map(optionKey));
  const currentKeys = new Set(variants.map((v) => optionKey(v.options || [])));
  const outOfSync =
    planned.length > 0 &&
    (planned.length !== variants.length || [...plannedKeys].some((k) => !currentKeys.has(k)));
  const title = (v) => (v.options?.length ? optionTitle(v.options, catalog) : "No options");
  const err = (i, key) => errors[`variants.${i}.${key}`];

  function toggleAttr(id) {
    setChosen((c) => {
      const next = { ...c };
      if (next[id]) delete next[id];
      else next[id] = new Set();
      return next;
    });
  }
  function toggleValue(attrId, valueId) {
    setChosen((c) => {
      const set = new Set(c[attrId]);
      if (set.has(valueId)) set.delete(valueId);
      else set.add(valueId);
      return { ...c, [attrId]: set };
    });
  }
  function allValues(a, on) {
    setChosen((c) => ({ ...c, [a.id]: new Set(on ? a.values.map((v) => v.id) : []) }));
  }
  const skuFor = (options) =>
    [
      (productCode || productName || "SKU")
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 40) || "SKU",
      ...[...options]
        .sort(
          (a, b) =>
            (catalog.get(a.attributeId)?.position ?? 0) -
              (catalog.get(b.attributeId)?.position ?? 0) || a.attributeId - b.attributeId,
        )
        .map((o) =>
          String(catalog.get(o.attributeId)?.values.get(o.valueId)?.value || o.valueId)
            .toUpperCase()
            .replace(/[^A-Z0-9]+/g, ""),
        ),
    ]
      .join("-")
      .slice(0, 191);
  const fresh = (options) => ({
    key: newKey(),
    sku: skuFor(options),
    amount: variants.find((v) => v.amount)?.amount || "",
    stock: 0,
    lowStockThreshold: 3,
    image: "",
    images: [],
  });
  function generate(force = false) {
    if (!planned.length) return;
    const next = mergeVariants(planned, variants, fresh);
    const kept = new Set(next.map((v) => v.key));
    const dropped = variants.filter((v) => !kept.has(v.key));
    if (!force && dropped.some((v) => v.id)) {
      setPending({ next, dropped });
      return;
    }
    setPending(null);
    onChange(next);
  }
  function edit(key, field, value) {
    onChange((rows) => rows.map((v) => (v.key === key ? { ...v, [field]: value } : v)));
  }
  function remove(key) {
    onChange((rows) => rows.filter((v) => v.key !== key));
  }
  function applyBulk() {
    onChange((rows) =>
      rows.map((v) => ({
        ...v,
        ...(bulk.amount !== "" ? { amount: bulk.amount } : {}),
        ...(bulk.stock !== "" ? { stock: bulk.stock } : {}),
      })),
    );
  }
  const manualOptions = selectedAttrs
    .map((a) => ({ attributeId: a.id, valueId: Number(manual[a.id]) }))
    .filter((o) => o.valueId);
  const manualKey = manualOptions.length === selectedAttrs.length ? optionKey(manualOptions) : null;
  function addManual() {
    if (!manualKey || currentKeys.has(manualKey)) return;
    onChange([...variants, { ...fresh(manualOptions), options: manualOptions }]);
    setManual({});
  }
  async function uploadMain(v, file) {
    await upload(file, (url) => edit(v.key, "image", url));
  }
  async function uploadGallery(v, files) {
    for (const file of files) {
      let done = false;
      await upload(file, (url) => {
        done = true;
        onChangeGallery(v.key, (list) =>
          list.length >= 12 ? list : [...list, { url, alt: `${productName || "Product"} – ${title(v)}` }],
        );
      });
      if (!done) break;
    }
  }
  // Gallery uploads resolve one at a time; read the latest rows through the updater.
  function onChangeGallery(key, fn) {
    onChange((rows) => rows.map((v) => (v.key === key ? { ...v, images: fn(v.images || []) } : v)));
  }
  const shown = variants
    .map((v, index) => ({ v, index }))
    .filter(
      ({ v }) =>
        !filter ||
        `${title(v)} ${v.sku}`.toLowerCase().includes(filter.trim().toLowerCase()),
    );

  if (!attributes.length)
    return (
      <div className="ops-subcard">
        <p className="ops-label">Stock keeping units</p>
        <h3>Variants</h3>
        <p className="ops-empty">
          No attributes exist yet. <Link href="/admin/attributes">Create attributes and values</Link>{" "}
          (for example Size and Color) before adding product variants.
        </p>
      </div>
    );

  return (
    <div className="ops-subcard ops-variants">
      <p className="ops-label">Stock keeping units</p>
      <h3>Variants ({variants.length})</h3>
      <p>
        Choose attributes and their values, then generate every combination. Existing variants keep
        their SKU, price, stock and images when combinations are regenerated.
      </p>
      {errors.variants && <p className="ops-error">{errors.variants.join(" · ")}</p>}

      <fieldset className="ops-attr-picker">
        <legend className="ops-label">1 / Attributes</legend>
        <div className="ops-chips">
          {attributes.map((a) => (
            <label key={a.id} className="ops-chip-toggle" data-on={Boolean(chosen[a.id])}>
              <input type="checkbox" checked={Boolean(chosen[a.id])} onChange={() => toggleAttr(a.id)} />
              {a.name}
              <small>{a.values.length}</small>
            </label>
          ))}
        </div>
      </fieldset>

      {selectedAttrs.length > 0 && (
        <fieldset className="ops-attr-picker">
          <legend className="ops-label">2 / Values</legend>
          {selectedAttrs.map((a) => (
            <div key={a.id} className="ops-attr-values">
              <div className="ops-cardhead">
                <b>{a.name}</b>
                <div className="ops-actions">
                  <button type="button" className="ops-link" onClick={() => allValues(a, true)}>
                    Select all
                  </button>
                  <button type="button" className="ops-link" onClick={() => allValues(a, false)}>
                    Clear
                  </button>
                </div>
              </div>
              {a.values.length ? (
                <div className="ops-chips">
                  {a.values.map((v) => (
                    <label key={v.id} className="ops-chip-toggle" data-on={chosen[a.id].has(v.id)}>
                      <input
                        type="checkbox"
                        checked={chosen[a.id].has(v.id)}
                        onChange={() => toggleValue(a.id, v.id)}
                      />
                      {v.value}
                    </label>
                  ))}
                </div>
              ) : (
                <small>
                  {a.name} has no values. <Link href="/admin/attributes?tab=values">Add values</Link>.
                </small>
              )}
            </div>
          ))}
          <div className="ops-actions ops-generate">
            <button
              type="button"
              className="ops-btn ops-primary"
              disabled={!planned.length || planned.length > MAX}
              onClick={() => generate(false)}
            >
              {variants.length ? <RefreshCcw size={14} /> : <Wand2 size={14} />}
              {variants.length ? "Regenerate" : "Generate"} {planned.length} combination
              {planned.length === 1 ? "" : "s"}
            </button>
            {planned.length > MAX && (
              <small className="ops-error">At most {MAX} variants per product. Select fewer values.</small>
            )}
            {outOfSync && planned.length <= MAX && (
              <small>The selection differs from the current variants. Generate to apply it.</small>
            )}
          </div>
        </fieldset>
      )}

      {pending && (
        <div className="ops-notice" role="alertdialog" aria-label="Confirm regeneration">
          <div>
            <b>
              {pending.dropped.length} existing variant(s) are not in the new selection and will be
              removed when you save: {pending.dropped.map((v) => v.sku).join(", ")}.
            </b>
            <p>SKUs with orders or stock history cannot be removed; set their stock to zero instead.</p>
            <div className="ops-actions">
              <button type="button" className="ops-btn ops-danger" onClick={() => generate(true)}>
                Regenerate anyway
              </button>
              <button type="button" className="ops-btn" onClick={() => setPending(null)}>
                Keep current variants
              </button>
            </div>
          </div>
        </div>
      )}

      {variants.length > 0 && (
        <>
          <div className="ops-filters ops-variant-tools">
            <label className="ops-search">
              Filter variants
              <div>
                <Search size={15} />
                <input
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                  placeholder="e.g. Black or XL"
                />
              </div>
            </label>
            <label>
              Price for all (NPR)
              <input
                type="number"
                min={0}
                step=".01"
                value={bulk.amount}
                onChange={(e) => setBulk({ ...bulk, amount: e.target.value })}
              />
            </label>
            <label>
              Stock for all
              <input
                type="number"
                min={0}
                value={bulk.stock}
                onChange={(e) => setBulk({ ...bulk, stock: e.target.value })}
              />
            </label>
            <button
              type="button"
              className="ops-btn"
              disabled={bulk.amount === "" && bulk.stock === ""}
              onClick={applyBulk}
            >
              Apply to all
            </button>
          </div>
          <div className="ops-scroll" role="region" aria-label="Product variants" tabIndex={0}>
            <table className="ops-variant-table">
              <thead>
                <tr>
                  <th>Variant</th>
                  <th>SKU</th>
                  <th>Price (NPR)</th>
                  <th>Stock</th>
                  <th>Alert at</th>
                  <th>Images</th>
                  <th>Action</th>
                </tr>
              </thead>
              {shown.map(({ v, index }) => {
                const expanded = open.has(v.key);
                const count = (v.image ? 1 : 0) + (v.images?.length || 0);
                const rowErrors = ["options", "sku", "price", "stock"].flatMap((k) => err(index, k) || []);
                return (
                  <tbody key={v.key} data-open={expanded}>
                    <tr>
                      <td data-label="Variant">
                        <div className="ops-cell">
                          <b>{title(v)}</b>
                          <small>{v.id ? `Variant #${v.id}` : "New"}</small>
                        </div>
                      </td>
                      <td data-label="SKU">
                        <input
                          aria-label={`SKU for ${title(v)}`}
                          name={`variants.${index}.sku`}
                          value={v.sku}
                          maxLength={191}
                          aria-invalid={!!err(index, "sku")}
                          onChange={(e) => edit(v.key, "sku", e.target.value)}
                        />
                      </td>
                      <td data-label="Price (NPR)">
                        <input
                          aria-label={`Price for ${title(v)}`}
                          name={`variants.${index}.price`}
                          type="number"
                          min={0}
                          step=".01"
                          value={v.amount}
                          aria-invalid={!!err(index, "price")}
                          onChange={(e) => edit(v.key, "amount", e.target.value)}
                        />
                      </td>
                      <td data-label="Stock">
                        <input
                          aria-label={`Stock for ${title(v)}`}
                          name={`variants.${index}.stock`}
                          type="number"
                          min={0}
                          value={v.stock}
                          aria-invalid={!!err(index, "stock")}
                          onChange={(e) => edit(v.key, "stock", e.target.value)}
                        />
                      </td>
                      <td data-label="Alert at">
                        <input
                          aria-label={`Low-stock alert for ${title(v)}`}
                          type="number"
                          min={0}
                          value={v.lowStockThreshold}
                          onChange={(e) => edit(v.key, "lowStockThreshold", e.target.value)}
                        />
                      </td>
                      <td data-label="Images">
                        <button
                          type="button"
                          className="ops-btn"
                          aria-expanded={expanded}
                          aria-label={`${expanded ? "Hide" : "Manage"} images for ${title(v)}`}
                          onClick={() =>
                            setOpen((s) => {
                              const n = new Set(s);
                              if (n.has(v.key)) n.delete(v.key);
                              else n.add(v.key);
                              return n;
                            })
                          }
                        >
                          <Images size={14} /> {count || "Add"}
                          <ChevronDown size={14} className="ops-rotate" data-open={expanded} />
                        </button>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="ops-btn"
                          aria-label={`Remove ${title(v)}`}
                          onClick={() => remove(v.key)}
                        >
                          <Trash2 size={14} />
                        </button>
                      </td>
                    </tr>
                    {rowErrors.length > 0 && (
                      <tr className="ops-variant-error">
                        <td colSpan={7}>
                          <small className="ops-error">{rowErrors.join(" · ")}</small>
                        </td>
                      </tr>
                    )}
                    {expanded && (
                      <tr className="ops-variant-media">
                        <td colSpan={7}>
                          <div className="ops-media-grid">
                            <div>
                              <p className="ops-label">Main image / {title(v)}</p>
                              {isLocal(v.image) ? (
                                <div className="ops-media-tile">
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img src={v.image} alt={`${title(v)} main`} />
                                  <button
                                    type="button"
                                    aria-label="Remove main image"
                                    onClick={() => edit(v.key, "image", "")}
                                  >
                                    <X size={13} />
                                  </button>
                                </div>
                              ) : (
                                <span className="ops-media-tile ops-media-empty">
                                  <Layers3 size={18} />
                                  <small>Optional</small>
                                </span>
                              )}
                              <label className="ops-upload">
                                <ImagePlus size={14} /> {v.image ? "Replace" : "Upload"} main image
                                <input
                                  type="file"
                                  accept="image/png,image/jpeg,image/webp,image/avif"
                                  onChange={(e) => {
                                    const file = e.target.files[0];
                                    e.target.value = "";
                                    if (file) uploadMain(v, file);
                                  }}
                                />
                              </label>
                              {err(index, "image") && (
                                <small className="ops-error">{err(index, "image").join(" · ")}</small>
                              )}
                            </div>
                            <div>
                              <p className="ops-label">
                                Gallery / carousel ({v.images?.length || 0}/12)
                              </p>
                              <div className="ops-media-row">
                                {(v.images || []).map((im, j) => (
                                  <div className="ops-media-tile" key={`${im.url}-${j}`}>
                                    {isLocal(im.url) && (
                                      // eslint-disable-next-line @next/next/no-img-element
                                      <img src={im.url} alt={im.alt} />
                                    )}
                                    <button
                                      type="button"
                                      aria-label={`Remove gallery image ${j + 1}`}
                                      onClick={() =>
                                        onChangeGallery(v.key, (list) => list.filter((_, k) => k !== j))
                                      }
                                    >
                                      <X size={13} />
                                    </button>
                                  </div>
                                ))}
                                {!v.images?.length && (
                                  <span className="ops-media-tile ops-media-empty">
                                    <Images size={18} />
                                    <small>Optional</small>
                                  </span>
                                )}
                              </div>
                              <label className="ops-upload" aria-disabled={(v.images?.length || 0) >= 12}>
                                <ImagePlus size={14} /> Upload gallery images
                                <input
                                  type="file"
                                  multiple
                                  disabled={(v.images?.length || 0) >= 12}
                                  accept="image/png,image/jpeg,image/webp,image/avif"
                                  onChange={(e) => {
                                    const files = [...e.target.files].slice(0, 12 - (v.images?.length || 0));
                                    e.target.value = "";
                                    if (files.length) uploadGallery(v, files);
                                  }}
                                />
                              </label>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </tbody>
                );
              })}
            </table>
          </div>
          {!shown.length && <p className="ops-empty">No variants match this filter.</p>}
        </>
      )}

      {selectedAttrs.length > 0 && (
        <div className="ops-filters ops-manual">
          {selectedAttrs.map((a) => (
            <label key={a.id}>
              {a.name}
              <select
                value={manual[a.id] || ""}
                onChange={(e) => setManual({ ...manual, [a.id]: e.target.value })}
              >
                <option value="">Select</option>
                {a.values
                  .filter((v) => chosen[a.id].has(v.id))
                  .map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.value}
                    </option>
                  ))}
              </select>
            </label>
          ))}
          <button
            type="button"
            className="ops-btn"
            disabled={!manualKey || currentKeys.has(manualKey) || variants.length >= MAX}
            onClick={addManual}
          >
            <Plus size={14} /> Add combination
          </button>
          {manualKey && currentKeys.has(manualKey) && <small>That combination already exists.</small>}
        </div>
      )}
    </div>
  );
}
