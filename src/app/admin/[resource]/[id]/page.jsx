import { notFound } from "next/navigation";
import { adminPageUser } from "@/lib/admin/access";
import { directory, human, moment } from "@/lib/admin/directory";
import { idSchema } from "@/lib/admin/policies";
import { attributeCatalog, categoryRows, readAdmin } from "@/lib/admin/queries";
import { variantLabel } from "@/lib/variants";
import { Action, Back, Badge, Heading } from "@/components/admin/Panel";
import Editor from "@/components/admin/Editor";
import OrderDetail from "@/components/admin/OrderDetail";

export default async function RecordPage({ params }) {
  await adminPageUser();
  const { resource, id } = await params;
  if (!Object.hasOwn(directory, resource)) notFound();
  const def = directory[resource],
    fresh = id === "new";
  if (def.custom || (fresh && !def.create) || (!fresh && !idSchema.safeParse(id).success))
    notFound();
  let r;
  try {
    r = fresh ? null : JSON.parse(JSON.stringify(await readAdmin(resource, Number(id))));
  } catch (e) {
    if (e.status === 404) notFound();
    throw e;
  }
  const [categories, attributes] = await Promise.all([
    ["products", "categories"].includes(resource) ? categoryRows() : [],
    resource === "products" ? attributeCatalog() : [],
  ]);
  const title = fresh
    ? `New ${def.one}`
    : r.name ||
      r.title ||
      r.sku ||
      r.number ||
      r.filename ||
      [r.firstName, r.lastName].filter(Boolean).join(" ") ||
      def.one;
  return (
    <>
      <Back href={`/admin/${resource}`}>Back to {def.name.toLowerCase()}</Back>
      <Heading
        eyebrow={`${def.group} / ${def.one}`}
        title={title}
        description={
          fresh
            ? "Create a new record in the operations directory."
            : resource === "inventory"
              ? `${r.product.name} · ${variantLabel(r)}`
              : `Record #${id} · Updated ${moment(r.updatedAt)} NPT`
        }
      >
        {resource === "inventory" && (
          <Action href={`/admin/movements?variantId=${id}`}>View stock ledger</Action>
        )}
      </Heading>
      {resource === "orders" ? (
        <OrderDetail key={`${id}:${r.updatedAt}`} order={r} />
      ) : resource === "customers" ? (
        <section className="ops-card">
          <p className="ops-label">Account / customer profile</p>
          <h2>
            {r.firstName} {r.lastName}
          </h2>
          <dl className="ops-facts">
            {[
              ["Email", r.email],
              ["Phone", r.phone],
              ["Joined", moment(r.createdAt)],
              [
                "Verification",
                <Badge key="verified" value={r.isVerified ? "VERIFIED" : "UNVERIFIED"} />,
              ],
              ["Orders placed", r._count.orders],
            ].map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
          <div className="ops-actions">
            <Action href={`/admin/orders?userId=${id}`}>Order history</Action>
            <Action href={`/admin/addresses?userId=${id}`}>Saved addresses</Action>
          </div>
        </section>
      ) : resource === "uploads" ? (
        <section className="ops-card">
          <p className="ops-label">Upload / final report</p>
          <h2>
            {r.imported} imported · {r.rejected} rejected
          </h2>
          <div className="ops-actions">
            <a className="ops-btn" href={`/api/v1/admin/excel?reportId=${id}`} download>
              Download error report
            </a>
          </div>
          {Array.isArray(r.details) && r.details.length > 0 ? (
            <div className="ops-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Source row</th>
                    <th>SKU</th>
                    <th>Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {r.details.map((v, i) => (
                    <tr key={i}>
                      <td>{v.row}</td>
                      <td>{v.sku}</td>
                      <td>{Array.isArray(v.errors) ? v.errors.join(" · ") : human(v.errors)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="ops-empty">No row errors recorded.</p>
          )}
        </section>
      ) : (
        <Editor
          key={`${resource}:${id}:${r?.updatedAt || ""}`}
          resource={resource}
          record={r}
          categories={JSON.parse(JSON.stringify(categories))}
          attributes={attributes}
        />
      )}
    </>
  );
}
