"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  ArrowDownUp,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Layers3,
  PackageSearch,
  Plus,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { GlitchImage } from "@/components/ui/Brand";
import { Button, Input, Modal, Select, Sheet, Skeleton } from "@/components/ui/Primitives";
import { catalogLink, rupees } from "./format";
import { VariantSelector, WishButton, WishlistScope } from "./ProductControls";

const keys = [
  "q",
  "category",
  "color",
  "size",
  "minPrice",
  "maxPrice",
  "sort",
  "page",
  "inStock",
  "drop",
];
const normalized = (q) =>
  Object.fromEntries(
    keys
      .filter(
        (k) =>
          q[k] !== undefined &&
          q[k] !== null &&
          q[k] !== "" &&
          !(k === "page" && +q[k] === 1) &&
          !(k === "sort" && q[k] === "newest"),
      )
      .map((k) => [k, String(q[k])]),
  );
const cache = new Map();
function resultsFor(query) {
  const key = new URLSearchParams(normalized(query)).toString(),
    entry = cache.get(key);
  if (entry && Date.now() - entry.at < 30000) return entry.result;
  const result = fetch(`/api/v1/products?${key}`).then(async (res) => {
    const data = await res.json();
    if (!res.ok) throw Error(data.summary?.join(" ") || "Unable to load products.");
    return data;
  });
  cache.set(key, { at: Date.now(), result });
  if (cache.size > 40) cache.delete(cache.keys().next().value);
  result.catch(() => {
    if (cache.get(key)?.result === result) cache.delete(key);
  });
  return result;
}

function ProductTile({ product: p, index, onAdd, query }) {
  const photo = p.images[0];
  const available = p.variants.some((v) => v.stock > 0);
  const options = new URLSearchParams();
  if (query.color) options.set("color", query.color);
  if (query.size) options.set("size", query.size);
  const href = `/products/${encodeURIComponent(p.slug)}${options.size ? `?${options}` : ""}`;
  const colors = new Set(p.variants.map((v) => v.color)).size;
  return (
    <article className="product-card">
      <div className="product-art">
        <Link href={href} aria-label={`View ${p.name}`}>
          {photo ? (
            <GlitchImage
              src={photo.url}
              alt={photo.alt || p.name}
              sizes="(max-width: 599px) 48vw, (max-width: 899px) 33vw, 25vw"
            />
          ) : (
            <span className="no-image">
              <Layers3 size={36} />
            </span>
          )}
        </Link>
        <span className="art-id">GLT / {String(index).padStart(3, "0")}</span>
        <WishButton product={p} />
        <button
          className="quick-add"
          onClick={() => onAdd(p)}
          disabled={!available}
          aria-label={`Choose options for ${p.name}`}
        >
          <Plus size={16} /> <span>{available ? "Quick add" : "Sold out"}</span>
        </button>
      </div>
      <div className="product-caption">
        <span className="micro-label">{p.category.name}</span>
        <h3>
          <Link href={href}>{p.name}</Link>
        </h3>
        <div>
          <strong>{rupees(p.displayPrice ?? Math.min(...p.variants.map((v) => v.price)))}</strong>
          <small>
            {colors} {colors === 1 ? "color" : "colors"}
          </small>
        </div>
      </div>
    </article>
  );
}

function FilterForm({ query, facets, onApply, onReset }) {
  const [values, set] = useState({
    ...query,
    minPrice: query.minPrice !== undefined ? String(+query.minPrice / 100) : "",
    maxPrice: query.maxPrice !== undefined ? String(+query.maxPrice / 100) : "",
  });
  const [error, setError] = useState("");
  function field(key) {
    return { value: values[key] || "", onChange: (e) => set({ ...values, [key]: e.target.value }) };
  }
  function apply(e) {
    e.preventDefault();
    const min = values.minPrice === "" ? undefined : Math.round(Number(values.minPrice) * 100);
    const max = values.maxPrice === "" ? undefined : Math.round(Number(values.maxPrice) * 100);
    if (min !== undefined && max !== undefined && max < min) {
      setError("Maximum price must be greater than or equal to minimum price.");
      return;
    }
    onApply({
      color: values.color,
      size: values.size,
      inStock: values.inStock,
      minPrice: min,
      maxPrice: max,
    });
  }
  return (
    <form className="filter-form" onSubmit={apply}>
      {error && (
        <p role="alert" className="validation-summary">
          {error}
        </p>
      )}
      <Select label="Color" {...field("color")}>
        <option value="">All colors</option>
        {facets.colors.map((c) => (
          <option key={c}>{c}</option>
        ))}
      </Select>
      <Select label="Size" {...field("size")}>
        <option value="">All sizes</option>
        {facets.sizes.map((s) => (
          <option key={s}>{s}</option>
        ))}
      </Select>
      <fieldset>
        <legend>Price range (Rs.)</legend>
        <div className="range-fields">
          <Input
            label="Minimum"
            type="number"
            min="0"
            max="21474836.47"
            step="0.01"
            placeholder="0"
            {...field("minPrice")}
          />
          <Input
            label="Maximum"
            type="number"
            min="0"
            max="21474836.47"
            step="0.01"
            placeholder="Any"
            {...field("maxPrice")}
          />
        </div>
      </fieldset>
      <label className="stock-check">
        <input
          type="checkbox"
          checked={values.inStock === "1"}
          onChange={(e) => set({ ...values, inStock: e.target.checked ? "1" : "" })}
        />{" "}
        In-stock items only
      </label>
      <Button className="wide" type="submit">
        Apply filters <Check size={18} />
      </Button>
      <button type="button" className="text-button" onClick={onReset}>
        Clear filters
      </button>
    </form>
  );
}

export default function Catalog({
  initial,
  initialQuery,
  categories,
  facets,
  path = "/",
  title = "New arrivals",
  invalid = false,
}) {
  const [query, setQuery] = useState(() => normalized(initialQuery));
  const [data, setData] = useState(initial);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(
      invalid ? "The catalog link contains an invalid filter. Clear filters to browse." : "",
    );
  const [sheet, setSheet] = useState(false),
    [quick, setQuick] = useState(null);
  const revision = useRef(0);
  async function load(next) {
    const seq = ++revision.current;
    setQuery(next);
    setBusy(true);
    setError("");
    try {
      const result = await resultsFor(next);
      if (revision.current === seq) setData(result);
    } catch (e) {
      if (revision.current === seq) setError(e.message);
    } finally {
      if (revision.current === seq) setBusy(false);
    }
  }
  useEffect(() => {
    // Native query updates preserve the page and its exact scroll position.
    const restore = () => {
      if (location.pathname === path)
        load(normalized(Object.fromEntries(new URLSearchParams(location.search))));
    };
    window.addEventListener("popstate", restore);
    return () => {
      const token = revision;
      token.current++;
      window.removeEventListener("popstate", restore);
    };
  }, [path]);
  function nextQuery(changes) {
    return normalized({ ...query, page: undefined, ...changes });
  }
  function navigate(changes, replace = false) {
    const next = nextQuery(changes);
    const combined = {...next};
    if(path==="/"){
      const current=new URLSearchParams(location.search);
      for(const key of ["dropStatus","dropPage"]) if(current.has(key))combined[key]=current.get(key);
    }
    const url = catalogLink({}, combined, path);
    if (location.pathname + location.search + location.hash !== url)
      window.history[replace ? "replaceState" : "pushState"](null, "", url);
    load(next);
  }
  function anchor(changes) {
    const next = nextQuery(changes);
    return {
      href: catalogLink({}, next, path),
      onFocus: () => resultsFor(next).catch(() => {}),
      onPointerEnter: () => resultsFor(next).catch(() => {}),
      onClick: (e) => {
        if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        navigate(changes);
      },
    };
  }
  const filters = Object.entries(query).filter(([k]) => !["sort", "page", "category"].includes(k));
  const pages = Math.ceil(data.total / data.pageSize),
    page = Number(query.page || 1);
  const Heading = path === "/shop" ? "h1" : "h2";
  function reset() {
    const next = {};
    for (const k of keys) next[k] = undefined;
    navigate(next);
    setSheet(false);
  }
  return (
    <WishlistScope>
      <section className="store-section catalog-section store-frame" id="catalog" data-reveal>
        <div className="section-line">
          <div>
            <div className="eyebrow">
              <span /> PRODUCT INDEX &nbsp;/&nbsp; 02
            </div>
            <Heading>
              {title}
              <i aria-hidden="true">.</i>
            </Heading>
          </div>
          {path === "/" ? (
            <Link className="section-more" href="/shop">
              Full catalog <ArrowUpRight size={16} />
            </Link>
          ) : (
            <Layers3 className="section-symbol" size={29} />
          )}
        </div>
        <div className="catalog-tools">
          <nav className="category-tabs chip-row" aria-label="Catalog categories">
            <a
              {...anchor({ category: undefined })}
              aria-current={!query.category ? "true" : undefined}
            >
              All items
            </a>
            {categories.map((c) => (
              <a
                key={c.id}
                {...anchor({ category: c.slug })}
                aria-current={query.category === c.slug ? "true" : undefined}
              >
                {c.name}
              </a>
            ))}
          </nav>
          <div className="tool-buttons">
            <div className="sort-control">
              <ArrowDownUp size={15} />
              <select
                aria-label="Sort products"
                value={query.sort || "newest"}
                onChange={(e) => navigate({ sort: e.target.value })}
              >
                <option value="newest">Newest</option>
                <option value="price-asc">Price: low to high</option>
                <option value="price-desc">Price: high to low</option>
              </select>
              <ChevronDown size={13} />
            </div>
            <button className="filter-button" onClick={() => setSheet(true)}>
              <SlidersHorizontal size={16} /> Filters{" "}
              {filters.length > 0 && <b>{filters.length}</b>}
            </button>
          </div>
        </div>
        {filters.length > 0 && (
          <div className="applied-filters">
            {filters.map(([k, v]) => (
              <button key={k} onClick={() => navigate({ [k]: undefined })}>
                {
                  {
                    minPrice: "Min",
                    maxPrice: "Max",
                    q: "Search",
                    drop: "Drop",
                    color: "Color",
                    size: "Size",
                    inStock: "In stock",
                  }[k]
                }{" "}
                {k.includes("Price") ? rupees(v) : k === "inStock" ? "" : v}
                <X size={13} />
              </button>
            ))}
            <button onClick={reset}>Clear all</button>
          </div>
        )}
        <div className="result-meta" role="status">
          {busy
            ? "Loading inventory…"
            : `${data.total} ${data.total === 1 ? "item" : "items"} in index`}
        </div>
        {busy ? (
          <div className="product-grid" aria-busy="true">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="product-loader" />
            ))}
          </div>
        ) : error ? (
          <div className="empty-band" role="alert">
            <PackageSearch />
            <div>
              <h3>Index unavailable.</h3>
              <p>{error}</p>
              <button className="text-button" onClick={invalid ? reset : () => load(query)}>
                {invalid ? "Clear filters" : "Try again"} <ArrowRight size={15} />
              </button>
            </div>
          </div>
        ) : data.products.length ? (
          <div className="product-grid">
            {data.products.map((p, i) => (
              <ProductTile
                key={p.id}
                product={p}
                index={(data.page - 1) * data.pageSize + i + 1}
                query={query}
                onAdd={setQuick}
              />
            ))}
          </div>
        ) : (
          <div className="empty-band">
            <PackageSearch size={30} />
            <div>
              <h3>No pieces found.</h3>
              <p>Try a different size, collection, or keyword.</p>
              <button className="text-button" onClick={reset}>
                <ArrowLeft size={15} /> Browse all items
              </button>
            </div>
          </div>
        )}
        {!busy && !error && pages > 1 && (
          <nav className="pagination" aria-label="Catalog pages">
            {page > 1 && (
              <a {...anchor({ page: Math.min(page - 1, pages) })} aria-label="Previous page">
                <ChevronLeft size={18} />
              </a>
            )}
            <span>
              Page {page} / {pages}
            </span>
            {page < pages && (
              <a {...anchor({ page: page + 1 })} aria-label="Next page">
                <ChevronRight size={18} />
              </a>
            )}
          </nav>
        )}
        {sheet && (
          <Sheet title="Refine the index" open onClose={() => setSheet(false)}>
            <FilterForm
              query={query}
              facets={facets}
              onApply={(values) => {
                setSheet(false);
                navigate(values);
              }}
              onReset={() => {
                setSheet(false);
                navigate({
                  color: undefined,
                  size: undefined,
                  inStock: undefined,
                  minPrice: undefined,
                  maxPrice: undefined,
                });
              }}
            />
          </Sheet>
        )}
        {quick && (
          <Modal title={quick.name} open onClose={() => setQuick(null)}>
            <VariantSelector
              product={quick}
              preferredColor={query.color}
              preferredSize={query.size}
              onAdded={() => setQuick(null)}
            />
            <Link
              className="text-button"
              href={`/products/${quick.slug}`}
              onClick={() => setQuick(null)}
            >
              Product details <ArrowUpRight size={16} />
            </Link>
          </Modal>
        )}
      </section>
    </WishlistScope>
  );
}
