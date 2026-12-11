"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Download, Package } from "lucide-react";
import { notify, request } from "@/components/commerce/client";
import { addressLines, adminPolicy, statusSteps } from "@/lib/admin/policies";
import { money, human, moment } from "@/lib/admin/directory";
import { Badge } from "./Panel";
import { download } from "./binary";
import { variantLabel } from "@/lib/variants";

export default function OrderDetail({ order }) {
  const router = useRouter(),
    [status, setStatus] = useState(""),
    [note, setNote] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [refund, setRefund] = useState(null),
    [mobile, setMobile] = useState("");
  const allowed = order.payments.some((p) => p.status === "REFUNDING")
    ? []
    : (statusSteps[order.status] || []).filter(
        (s) =>
          s !== "CANCELLED" ||
          order.payments.some((p) => p.provider === "COD" && p.status === "DUE"),
      );
  async function act(fn) {
    setError("");
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setError(e.summary?.join(" · ") || e.message);
    } finally {
      setBusy(false);
    }
  }
  function change(e) {
    e.preventDefault();
    act(async () => {
      const body = { status, expectedStatus: order.status, note };
      const v = adminPolicy("orders").validate(body);
      if (!v.valid) throw new Error(v.summary.join(" · "));
      await request(`admin/orders/${order.id}`, "PUT", body);
      notify("Fulfillment updated. Customer notification queued.");
      setStatus("");
      setNote("");
      router.refresh();
    });
  }
  function issue(e) {
    e.preventDefault();
    act(async () => {
      await request("payments/refund", "POST", {
        number: order.number,
        transactionUuid: refund.transactionUuid,
        ...(mobile ? { mobile } : {}),
      });
      notify("Refund acknowledged.");
      setRefund(null);
      router.refresh();
    });
  }
  return (
    <>
      {error && (
        <div className="ops-notice" role="alert">
          {error}
        </div>
      )}
      <div className="ops-detail-grid">
        <section className="ops-card">
          <p className="ops-label">Order / fulfillment</p>
          <h2>
            <Package size={22} /> {human(order.status)}
          </h2>
          <small>Placed {moment(order.createdAt)} NPT</small>
          <form className="ops-subcard" onSubmit={change}>
            <h3>Update status</h3>
            {allowed.length ? (
              <>
                <label>
                  Next stage
                  <select required value={status} onChange={(e) => setStatus(e.target.value)}>
                    <option value="">Select stage</option>
                    {allowed.map((s) => (
                      <option key={s} value={s}>
                        {human(s)}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Customer-visible note
                  <input
                    maxLength={191}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Optional delivery update"
                  />
                </label>
                {status === "CANCELLED" && (
                  <p>Cancellation voids the COD amount and returns outstanding units to stock.</p>
                )}
                {status === "DELIVERED" &&
                  order.payments.some((p) => p.provider === "COD" && p.status === "DUE") && (
                    <p>Mark delivered only after collecting the COD amount.</p>
                  )}
                <button className="ops-btn ops-primary" disabled={busy || !status}>
                  {status === "CANCELLED" ? "Confirm cancellation" : "Save status"}
                </button>
              </>
            ) : (
              <p>
                No manual transition available. Electronic payments and refunds are confirmed by the
                gateway.
              </p>
            )}
          </form>
        </section>
        <section className="ops-card">
          <p className="ops-label">Destination / order snapshot</p>
          <h2>Ship to</h2>
          <address>
            {addressLines(order.addressSnapshot).map((line, i) => (
              <div key={i}>{line}</div>
            ))}
          </address>
          <p>
            {order.email}
            <br />
            {human(order.shippingMethod)} shipping
          </p>
          <button
            className="ops-btn"
            disabled={busy}
            onClick={() =>
              act(() => download(`/api/v1/admin/orders/${order.id}/invoice`, `${order.number}.pdf`))
            }
          >
            <Download size={15} />
            Download invoice PDF
          </button>
        </section>
      </div>
      <section className="ops-card">
        <p className="ops-label">Invoice / {order.number}</p>
        <h2>Order lines</h2>
        <div className="ops-scroll">
          <table>
            <thead>
              <tr>
                {["Product / SKU", "Options", "Unit price", "Qty", "Line total"].map((x) => (
                  <th key={x}>{x}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {order.items.map((i) => (
                <tr key={i.id}>
                  <td>
                    <div className="ops-cell">
                      <b>{i.name}</b>
                      <small>{i.sku}</small>
                    </div>
                  </td>
                  <td>
                    {variantLabel(i)}
                  </td>
                  <td>{money(i.price)}</td>
                  <td>{i.quantity}</td>
                  <td>{money(i.quantity * i.price)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <dl className="ops-totals">
          {[
            ["Subtotal", order.subtotal],
            ["Discount", -order.discount],
            ["Shipping", order.shipping],
            ["Total", order.total],
          ].map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{money(v)}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section className="ops-card">
        <p className="ops-label">Settlement / attempts</p>
        <h2>Payments</h2>
        <div className="ops-scroll">
          <table>
            <thead>
              <tr>
                {["Provider", "Reference", "Amount", "State", "Action"].map((x) => (
                  <th key={x}>{x}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {order.payments.map((p) => (
                <tr key={p.id}>
                  <td>{p.provider}</td>
                  <td>{p.refId || p.transactionUuid}</td>
                  <td>{money(p.amount)}</td>
                  <td>
                    <Badge value={p.status} />
                  </td>
                  <td>
                    {p.provider === "KHALTI" &&
                    ["EXCESS", "PAID", "PAID_REVIEW", "REFUNDING"].includes(p.status) ? (
                      <button
                        className="ops-btn"
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setRefund(p);
                          setMobile("");
                        }}
                      >
                        {p.status === "REFUNDING" ? "Recheck refund" : "Refund"}
                      </button>
                    ) : (
                      "—"
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {refund && (
          <form onSubmit={issue} className="ops-subcard">
            <h3>
              {refund.status === "REFUNDING" ? "Reconcile pending refund" : "Issue a full refund"} ·{" "}
              {money(refund.amount)}
            </h3>
            <p>
              Payment {refund.transactionUuid}. The verified gateway result updates finance,
              inventory and the customer timeline.
            </p>
            <label>
              Mobile (banking refund only)
              <input
                value={mobile}
                maxLength={10}
                onChange={(e) => setMobile(e.target.value)}
                inputMode="tel"
              />
            </label>
            <div className="ops-actions">
              <button className="ops-btn ops-danger" disabled={busy}>
                {refund.status === "REFUNDING" ? "Reconcile" : "Confirm full refund"}
              </button>
              <button
                type="button"
                className="ops-btn"
                disabled={busy}
                onClick={() => setRefund(null)}
              >
                Close
              </button>
            </div>
          </form>
        )}
      </section>
      <section className="ops-card">
        <p className="ops-label">Audit trail / NPT</p>
        <h2>Order timeline</h2>
        <ol className="ops-timeline">
          {order.events.map((ev, i) => (
            <li key={i}>
              <b>{human(ev.status)}</b>
              <small>{moment(ev.createdAt)}</small>
              {ev.note && <p>{ev.note}</p>}
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}
