"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Check, Heart, ShoppingBag } from "lucide-react";
import { Button } from "@/components/ui/Primitives";
import { changeLine, useBag } from "@/components/commerce/bag";
import { notify, openAuth, request } from "@/components/commerce/client";
import { openPanel, rupees } from "./format";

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

const unique = (values) => Array.from(new Set(values));

/** Resolve options to one concrete SKU before sending it to the shared bag. */
export function VariantSelector({
  product,
  sticky = false,
  onAdded,
  preferredColor,
  preferredSize,
}) {
  const variants = product.variants;
  const suggested = variants.find(
    (v) =>
      v.stock > 0 &&
      (!preferredColor || v.color === preferredColor) &&
      (!preferredSize || v.size === preferredSize),
  );
  const first = suggested || variants.find((v) => v.stock > 0) || variants[0];
  const [color, setColor] = useState(first?.color || "");
  const [size, setSize] = useState(first?.size || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const colors = unique(variants.map((v) => v.color)),
    sizes = unique(variants.map((v) => v.size));
  const sku = variants.find((v) => v.color === color && v.size === size);
  const row = variants.filter((v) => v.color === color);
  const addable = Boolean(sku?.stock > 0);
  function chooseColor(value) {
    setColor(value);
    setError("");
    const available = variants.filter((v) => v.color === value && v.stock > 0);
    setSize(available.find((v) => v.size === size)?.size || available[0]?.size || "");
  }
  async function add() {
    if (!addable || busy) return;
    setError("");
    setBusy(true);
    try {
      await changeLine(sku.id, 1, {
        variantId: sku.id,
        sku: sku.sku,
        color,
        size,
        price: sku.price,
        stock: sku.stock,
        productName: product.name,
        slug: product.slug,
        image: product.images[0]?.url || "",
      });
      onAdded?.();
      openPanel("cart");
    } catch (e) {
      setError(e.message || "Unable to add this item.");
    } finally {
      setBusy(false);
    }
  }
  const stock = !addable
    ? "Sold out"
    : sku.stock <= sku.lowStockThreshold
      ? `Only ${sku.stock} left`
      : "In stock";
  const label = busy ? "Adding…" : addable ? "Add to bag" : "Sold out";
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
      <fieldset>
        <legend>
          {product.option1Name} <b>/</b> {color}
        </legend>
        <div className="variant-options">
          {colors.map((c) => (
            <button
              type="button"
              key={c}
              aria-pressed={color === c}
              disabled={!variants.some((v) => v.color === c && v.stock > 0)}
              onClick={() => chooseColor(c)}
            >
              {color === c && <Check size={14} />} {c}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>
          {product.option2Name} <b>/</b> {size}
        </legend>
        <div className="variant-options">
          {sizes.map((s) => (
            <button
              type="button"
              key={s}
              aria-pressed={size === s}
              disabled={!row.some((v) => v.size === s && v.stock > 0)}
              onClick={() => {
                setSize(s);
                setError("");
              }}
            >
              {s}
            </button>
          ))}
        </div>
      </fieldset>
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
            <small>
              {color} / {size}
            </small>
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
