"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { Minus, Plus, ShoppingBag, Trash2 } from "lucide-react";
import { quote } from "@/lib/pricing";
import { Overlay } from "./Controls";
import { money, notify } from "./client";
import { changeLine, setPromo, subtotalOf, useBag } from "./bag";
import s from "./commerce.module.css";
import { variantLabel } from "@/lib/variants";

/** Sliding bag drawer with quantity edits and checkout entry. @param {{onClose:Function}} props */
export default function CartDrawer({ onClose }) {
  const { items, promoCode, ready } = useBag();
  const [promo, setPromoInput] = useState(promoCode || "");
  const [busy, setBusy] = useState(null);
  const subtotal = subtotalOf(items);
  let totals = { subtotal, shipping: 15000, discount: 0, total: subtotal + 15000 };
  try {
    totals = quote(subtotal, "STANDARD", promoCode);
  } catch {
    /* promo already validated when set */
  }

  async function qty(variantId, quantity) {
    setBusy(variantId);
    try {
      await changeLine(variantId, quantity);
    } catch (error) {
      notify(error.message);
    } finally {
      setBusy(null);
    }
  }

  function applyPromo(event) {
    event.preventDefault();
    try {
      setPromo(promo);
      notify(promo.trim() ? "Promo applied." : "Promo cleared.");
    } catch (error) {
      notify(error.message);
    }
  }

  return (
    <Overlay title="Shopping bag" drawer onClose={onClose}>
      {!ready && <p className={s.muted}>Loading your bag…</p>}
      {ready && !items.length && (
        <div className={s.empty}>
          <ShoppingBag size={36} />
          <p>Your bag is empty.</p>
          <Link className={s.primary} href="/shop" onClick={onClose}>
            Shop the catalog
          </Link>
        </div>
      )}
      {items.map((line) => (
        <article className={s.cartLine} key={line.variantId}>
          {line.image ? (
            <Image className={s.thumb} src={line.image} alt="" width={66} height={84} />
          ) : (
            <div className={s.thumb} aria-hidden="true" />
          )}
          <div>
            <p>
              <Link href={`/products/${line.slug}`} onClick={onClose}>
                {line.productName}
              </Link>
            </p>
            <small className={s.muted}>
              {variantLabel(line)}
            </small>
            <p className={s.price}>{money(line.price)}</p>
            <div className={s.stepper}>
              <button
                type="button"
                className={s.icon}
                aria-label="Decrease quantity"
                disabled={busy === line.variantId}
                onClick={() => qty(line.variantId, Math.max(0, line.quantity - 1))}
              >
                <Minus size={16} />
              </button>
              <output aria-live="polite">{line.quantity}</output>
              <button
                type="button"
                className={s.icon}
                aria-label="Increase quantity"
                disabled={busy === line.variantId || (Number.isInteger(line.stock) && line.quantity >= line.stock)}
                onClick={() => qty(line.variantId, line.quantity + 1)}
              >
                <Plus size={16} />
              </button>
              <button
                type="button"
                className={s.icon}
                aria-label={`Remove ${line.productName}`}
                disabled={busy === line.variantId}
                onClick={() => qty(line.variantId, 0)}
              >
                <Trash2 size={16} />
              </button>
            </div>
          </div>
        </article>
      ))}
      {items.length > 0 && (
        <div className={s.stack}>
          <form className={s.fields} onSubmit={applyPromo}>
            <label className={s.field}>
              Promo code
              <input value={promo} onChange={(e) => setPromoInput(e.target.value.toUpperCase())} placeholder="FIELD10" />
            </label>
            <button className={s.btn} type="submit">
              Apply
            </button>
          </form>
          <div className={s.line}>
            <span>Subtotal</span>
            <span className={s.price}>{money(totals.subtotal)}</span>
          </div>
          {totals.discount > 0 && (
            <div className={s.line}>
              <span>Discount</span>
              <span className={s.price}>-{money(totals.discount)}</span>
            </div>
          )}
          <div className={s.line}>
            <span>Est. shipping</span>
            <span className={s.price}>{money(totals.shipping)}</span>
          </div>
          <div className={`${s.line} ${s.total}`}>
            <span>Estimated total</span>
            <span className={s.price}>{money(totals.total)}</span>
          </div>
          <Link className={`${s.primary} ${s.wide}`} href="/checkout" onClick={onClose}>
            Checkout
          </Link>
        </div>
      )}
    </Overlay>
  );
}
