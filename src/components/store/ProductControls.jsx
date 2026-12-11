"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Check, Heart, ShoppingBag } from "lucide-react";
import { Button } from "@/components/ui/Primitives";
import { changeLine, useBag } from "@/components/commerce/bag";
import { notify, openAuth, request } from "@/components/commerce/client";
import { openPanel, rupees } from "./format";
import { variantLabel } from "@/lib/variants";

const Wishes = createContext(null);

/** Share one paged wishlist read between all cards, and discard results on account changes. */
export function WishlistScope({ children }) {
  const { user } = useBag();
  const [ids, setIds] = useState(null);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const id = user?.id;
  const owner = useRef(id);
  owner.current = id;
  useEffect(() => {
    let active = true;
    setIds(null);
    setError(false);
    if (id)
      (async () => {
        const saved = new Set();
        for (let page = 1; active; page++) {
          const { products } = await request(`account/wishlist?page=${page}`);
          products.forEach((p) => saved.add(p.id));
          if (products.length < 25) break;
        }
        if (active) setIds(saved);
      })().catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
    };
  }, [id, retry]);
  const toggle = useCallback(
    async (productId, saved) => {
      if (!id) {
        openAuth();
        return;
      }
      if (error) {
        setRetry((r) => r + 1);
        notify("Reloading your wishlist.");
        return;
      }
      await request("account/wishlist", saved ? "DELETE" : "PUT", { productId });
      if (owner.current !== id) return;
      setIds((previous) => {
        const next = new Set(previous);
        if (saved) next.delete(productId);
        else next.add(productId);
        return next;
      });
      notify(saved ? "Removed from wishlist." : "Saved to your wishlist.");
    },
    [id, error],
  );
  return (
    <Wishes.Provider value={{ ids, toggle, loading: Boolean(id) && !ids && !error }}>
      {children}
    </Wishes.Provider>
  );
}

export function WishButton({ product, withLabel = false }) {
  const { ids, toggle, loading } = useContext(Wishes);
  const [busy, setBusy] = useState(false);
  const saved = Boolean(ids?.has(product.id));
  const label = saved ? "Remove from wishlist" : "Save to wishlist";
  async function handle() {
    setBusy(true);
    try {
      await toggle(product.id, saved);
    } catch (e) {
      if (e.status === 401) openAuth();
      else notify(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <button
      type="button"
      className={`wish-btn ${withLabel ? "with-label" : ""}`}
      aria-label={`${label}: ${product.name}`}
      title={label}
      aria-pressed={saved}
      disabled={loading || busy}
      onClick={handle}
    >
      <Heart size={17} fill={saved ? "currentColor" : "none"} />
      {withLabel && <span>{label}</span>}
    </button>
  );
}

/** Shares the chosen SKU between the selector and the product gallery. */
const Selection = createContext(null);
export function VariantScope({ children }) {
  const [variant, setVariant] = useState(null);
  return <Selection.Provider value={{ variant, setVariant }}>{children}</Selection.Provider>;
}
/** The variant currently chosen on this page, or null outside a VariantScope. */
export function useSelectedVariant() {
  return useContext(Selection)?.variant ?? null;
}

/** Normalize to attribute lists and {attributeId: valueId} maps; legacy SKUs without options
 * become a single "Option" choice so they stay purchasable. */
function optionModel(product) {
  const variants = product.variants || [];
  if (product.attributes?.length && variants.every((v) => v.options?.length))
    return {
      attributes: product.attributes,
      rows: variants.map((v) => ({
        v,
        map: Object.fromEntries(v.options.map((o) => [o.attributeId, o.valueId])),
      })),
    };
  return {
    attributes: [
      {
        id: 0,
        name: "Option",
        values: variants.map((v) => ({ id: v.id, value: variantLabel(v) || v.sku })),
      },
    ],
    rows: variants.map((v) => ({ v, map: { 0: v.id } })),
  };
}

/** Value IDs implied by catalog filters (?opt=1,2 or the legacy ?color= / ?size= labels). */
function preferredValues(attributes, preferred = {}) {
  const ids = new Set(
    String(preferred.opt || "")
      .split(",")
      .filter(Boolean)
      .map(Number),
  );
  for (const a of attributes) {
    const label = preferred[a.name.toLowerCase()];
    if (typeof label !== "string") continue;
    const hit = a.values.find((x) => x.value.toLowerCase() === label.toLowerCase());
    if (hit) ids.add(hit.id);
  }
  return ids;
}

/** Resolve options to one concrete SKU before sending it to the shared bag. Only existing
 * combinations can be selected: choosing a value moves the other choices to the closest SKU. */
export function VariantSelector({ product, sticky = false, onAdded, preferred }) {
  const { attributes, rows } = useMemo(() => optionModel(product), [product]);
  const scope = useContext(Selection);
  const [selection, setSelection] = useState(() => {
    const want = preferredValues(attributes, preferred);
    const fits = (r) =>
      attributes.every((a) => {
        const wanted = a.values.filter((x) => want.has(x.id));
        return !wanted.length || wanted.some((x) => x.id === r.map[a.id]);
      });
    const first =
      rows.find((r) => r.v.stock > 0 && fits(r)) ||
      rows.find((r) => r.v.stock > 0) ||
      rows.find(fits) ||
      rows[0];
    return first ? { ...first.map } : {};
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const matches = (r, sel, skip) =>
    attributes.every((a) => a.id === skip || sel[a.id] === r.map[a.id]);
  const sku = rows.find((r) => matches(r, selection))?.v;
  const setVariant = scope?.setVariant;
  useEffect(() => {
    setVariant?.(sku || null);
  }, [sku, setVariant]);
  const addable = Boolean(sku?.stock > 0);
  function choose(attributeId, valueId) {
    setError("");
    const candidates = rows.filter((r) => r.map[attributeId] === valueId);
    if (!candidates.length) return;
    // Keep as many current choices as possible; among equals prefer an in-stock SKU.
    const score = (r) =>
      attributes.filter((a) => a.id !== attributeId && selection[a.id] === r.map[a.id]).length * 2 +
      (r.v.stock > 0 ? 1 : 0);
    const best = candidates.reduce((x, y) => (score(y) > score(x) ? y : x));
    setSelection({ ...best.map });
  }
  function state(attributeId, valueId) {
    const withValue = rows.filter((r) => r.map[attributeId] === valueId);
    if (!withValue.length) return "missing";
    const exact = withValue.filter((r) => matches(r, selection, attributeId));
    if (!exact.length) return "other";
    return exact.some((r) => r.v.stock > 0) ? "ok" : "soldout";
  }
  async function add() {
    if (!addable || busy) return;
    setError("");
    setBusy(true);
    try {
      await changeLine(sku.id, 1, {
        variantId: sku.id,
        sku: sku.sku,
        title: sku.title,
        options: variantLabel(sku),
        color: sku.color,
        size: sku.size,
        price: sku.price,
        stock: sku.stock,
        productName: product.name,
        slug: product.slug,
        image: sku.image || product.images[0]?.url || "",
      });
      onAdded?.();
      openPanel("cart");
    } catch (e) {
      setError(e.message || "Unable to add this item.");
    } finally {
      setBusy(false);
    }
  }
  const stock = !sku
    ? "Unavailable"
    : !addable
      ? "Sold out"
      : sku.stock <= sku.lowStockThreshold
        ? `Only ${sku.stock} left`
        : "In stock";
  const label = busy ? "Adding…" : addable ? "Add to bag" : sku ? "Sold out" : "Unavailable";
  const chosenLabel = (a) => a.values.find((x) => x.id === selection[a.id])?.value || "—";
  return (
    <div className="variant-selector">
      <div className="variant-value" aria-live="polite">
        <strong>{sku ? rupees(sku.price) : "Unavailable"}</strong>
        <span className="stock-status" data-available={addable}>
          <i />
          {stock}
        </span>
      </div>
      <div className="sku-code">
        SKU <b>/</b> {sku?.sku || "—"}
      </div>
      {attributes.map((a) => (
        <fieldset key={a.id}>
          <legend>
            {a.name} <b>/</b> {chosenLabel(a)}
          </legend>
          <div className="variant-options">
            {a.values.map((x) => {
              const st = state(a.id, x.id);
              const pressed = selection[a.id] === x.id;
              return (
                <button
                  type="button"
                  key={x.id}
                  aria-pressed={pressed}
                  data-state={st}
                  disabled={st === "missing"}
                  title={
                    st === "soldout"
                      ? "Sold out in this combination"
                      : st === "other"
                        ? "Available with other options"
                        : undefined
                  }
                  onClick={() => choose(a.id, x.id)}
                >
                  {pressed && <Check size={14} />} {x.value}
                  {st === "soldout" && <span className="sr-only"> (sold out)</span>}
                  {st === "other" && <span className="sr-only"> (changes other options)</span>}
                </button>
              );
            })}
          </div>
        </fieldset>
      ))}
      {error && (
        <p role="alert" className="validation-summary">
          {error}
        </p>
      )}
      <Button disabled={!addable || busy} className="wide add-action" onClick={add}>
        {label}
        <ShoppingBag size={18} />
      </Button>
      {sticky && (
        <div className="mobile-purchase">
          <div>
            <small>{sku ? variantLabel(sku) : "Unavailable"}</small>
            <strong>{sku ? rupees(sku.price) : "Unavailable"}</strong>
          </div>
          <Button disabled={!addable || busy} onClick={add}>
            {label}
            <ShoppingBag size={17} />
          </Button>
        </div>
      )}
    </div>
  );
}
