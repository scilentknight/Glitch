"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { followOrder, money, notify, pretty, request } from "@/components/commerce/client";
import s from "@/components/commerce/commerce.module.css";
import { variantLabel } from "@/lib/variants";

const paymentCopy = {
  paid: "Payment confirmed.",
  failed: "Payment failed. You can retry or switch to cash on delivery.",
  pending: "Payment is still pending. Refresh status or retry.",
  unavailable: "That payment method is unavailable. Choose another option.",
};

export default function OrderClient() {
  const { number } = useParams();
  const search = useSearchParams();
  const router = useRouter();
  const [order, setOrder] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const payment = search.get("payment");

  useEffect(() => {
    let active = true;
    request(`orders/${encodeURIComponent(number)}`)
      .then((data) => {
        if (active) setOrder(data.order);
      })
      .catch((err) => {
        if (active) setError(err.message || "Order not found.");
      });
    return () => {
      active = false;
    };
  }, [number]);

  async function pay(provider) {
    setBusy(provider);
    try {
      const receipt = await request("payments/retry", "POST", { number, provider });
      followOrder(receipt, router);
    } catch (err) {
      notify(err.message);
    } finally {
      setBusy("");
    }
  }

  async function recheck() {
    setBusy("recheck");
    try {
      await request("payments/reconcile", "POST", { number });
      notify("Status refreshed.");
      const refreshed = await request(`orders/${encodeURIComponent(number)}`);
      setOrder(refreshed.order);
    } catch (err) {
      notify(err.message);
    } finally {
      setBusy("");
    }
  }

  if (error) {
    return (
      <main className={s.page}>
        <h1>Order unavailable</h1>
        <p className={s.muted}>{error}</p>
        <Link className={s.primary} href="/shop">
          Back to shop
        </Link>
      </main>
    );
  }

  if (!order) {
    return (
      <main className={s.page}>
        <p className={s.muted}>Loading order…</p>
      </main>
    );
  }

  const snap = order.addressSnapshot || {};
  const pending = order.status === "PENDING_PAYMENT";

  return (
    <main className={s.page}>
      <p className={s.eyebrow}>Order</p>
      <h1>{order.number}</h1>
      <p className={s.muted}>
        Status: <strong>{pretty(order.status)}</strong>
      </p>
      {payment && paymentCopy[payment] && (
        <div className={s.summary} role="status">
          {paymentCopy[payment]}
        </div>
      )}
      <div className={s.split}>
        <section className={`${s.panel} ${s.stack}`}>
          <h2>Items</h2>
          <ul className={s.summaryList}>
            {(order.items || []).map((item) => (
              <li key={`${item.sku}-${item.quantity}`}>
                <span>
                  {item.name} · {variantLabel(item)} × {item.quantity}
                </span>
                <span>{money(item.price * item.quantity)}</span>
              </li>
            ))}
          </ul>
          <div className={s.line}>
            <span>Subtotal</span>
            <span>{money(order.subtotal)}</span>
          </div>
          {order.discount > 0 && (
            <div className={s.line}>
              <span>Discount</span>
              <span>-{money(order.discount)}</span>
            </div>
          )}
          <div className={s.line}>
            <span>Shipping ({pretty(order.shippingMethod)})</span>
            <span>{money(order.shipping)}</span>
          </div>
          <div className={`${s.line} ${s.total}`}>
            <span>Total</span>
            <strong>{money(order.total)}</strong>
          </div>
        </section>
        <section className={`${s.panel} ${s.stack}`}>
          <h2>Delivery</h2>
          <p>
            <strong>{snap.fullName}</strong>
          </p>
          <p className={s.muted}>
            {snap.street}
            {snap.landmark ? `, ${snap.landmark}` : ""}
            <br />
            Ward {snap.ward}, {snap.municipality}, {snap.district}, {snap.province}
            <br />
            {snap.phone || `${snap.countryCode || ""}${snap.number || ""}`}
          </p>
          <h2>Tracking</h2>
          <ol className={s.timeline}>
            {(order.events || []).map((event, index) => (
              <li key={`${event.status}-${index}`}>
                <strong>{pretty(event.status)}</strong>
                <small className={s.muted}>
                  {event.note} · {new Date(event.createdAt).toLocaleString()}
                </small>
              </li>
            ))}
          </ol>
          {pending && (
            <div className={s.actions}>
              <button type="button" className={s.primary} disabled={Boolean(busy)} onClick={() => pay("ESEWA")}>
                {busy === "ESEWA" ? "Starting…" : "Retry eSewa"}
              </button>
              <button type="button" className={s.btn} disabled={Boolean(busy)} onClick={() => pay("KHALTI")}>
                Khalti
              </button>
              <button type="button" className={s.btn} disabled={Boolean(busy)} onClick={() => pay("CONNECTIPS")}>
                ConnectIPS
              </button>
              <button type="button" className={s.btn} disabled={Boolean(busy)} onClick={() => pay("COD")}>
                Switch to COD
              </button>
              <button type="button" className={s.btn} disabled={Boolean(busy)} onClick={recheck}>
                {busy === "recheck" ? "Checking…" : "Refresh status"}
              </button>
            </div>
          )}
          <Link className={s.btn} href="/account">
            My account
          </Link>
        </section>
      </div>
    </main>
  );
}
