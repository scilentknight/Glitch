import Link from "next/link";
import { ArrowRight, Banknote, Boxes, PackageCheck, ShoppingBag } from "lucide-react";
import { adminPageUser } from "@/lib/admin/access";
import { dashboard, listAdmin } from "@/lib/admin/queries";
import { money, date } from "@/lib/admin/directory";
import { LazyChart } from "@/components/admin/LazyTools";
import { Action, Badge, Heading, Notice } from "@/components/admin/Panel";

export default async function Overview({ searchParams }) {
  await adminPageUser();
  const params = await searchParams;
  let d;
  try {
    d = await dashboard(params);
  } catch (e) {
    if (e.status !== 422 && e.name !== "ZodError") throw e;
    return (
      <>
        <Heading
          eyebrow="Command / overview"
          title="Operations"
          description="Daily catalog and fulfillment signals."
        />
        <Notice>
          Select a valid date range between one and 366 days. <Link href="/admin">Reset dates</Link>
        </Notice>
      </>
    );
  }
  const recent = await listAdmin("orders", { pageSize: 5 });
  return (
    <>
      <Heading
        eyebrow="Command / overview"
        title="Operations"
        description="Your sales, fulfillment and inventory signal from Kathmandu."
      >
        <Action href="/admin/products/new" primary>
          New product
        </Action>
      </Heading>
      <form className="ops-filters" method="get" action="/admin">
        <span className="ops-label">Reporting window / NPT</span>
        <label>
          From
          <input type="date" name="from" defaultValue={d.rows[0].day} required />
        </label>
        <label>
          Through
          <input type="date" name="to" defaultValue={d.rows.at(-1).day} required />
        </label>
        <button className="ops-btn">Apply dates</button>
      </form>
      <div className="ops-metrics">
        {[
          [Banknote, "Booked revenue", money(d.revenue), "Confirmed through delivered"],
          [ShoppingBag, "Orders placed", d.orders, `${d.sales} confirmed sales`],
          [PackageCheck, "Units sold", d.units, "Within reporting window"],
          [
            Boxes,
            "Low-stock SKUs",
            d.lowStock,
            "View current stock alerts",
            "/admin/inventory?low=1",
          ],
        ].map(([Icon, label, val, note, href]) => (
          <article key={label}>
            <div>
              <Icon size={18} />
              <span className="ops-label">{label}</span>
            </div>
            <strong>{val}</strong>
            {href ? <Link href={href}>{note} ↗</Link> : <small>{note}</small>}
          </article>
        ))}
      </div>
      <LazyChart rows={d.rows} />
      <section className="ops-card">
        <div className="ops-cardhead">
          <div>
            <p className="ops-label">Dispatch / latest activity</p>
            <h2>Recent orders</h2>
          </div>
          <Action href="/admin/orders">All orders</Action>
        </div>
        {recent.rows.length ? (
          <div className="ops-scroll">
            <table>
              <thead>
                <tr>
                  {["Reference", "Placed", "Status", "Total", ""].map((c) => (
                    <th key={c}>{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {recent.rows.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <Link href={`/admin/orders/${r.id}`}>{r.number}</Link>
                    </td>
                    <td>{date(r.createdAt)}</td>
                    <td>
                      <Badge value={r.status} />
                    </td>
                    <td>{money(r.total)}</td>
                    <td>
                      <Link href={`/admin/orders/${r.id}`} aria-label={`Open ${r.number}`}>
                        <ArrowRight size={16} />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="ops-empty">No orders yet. New orders will appear here after checkout.</p>
        )}
      </section>
    </>
  );
}
