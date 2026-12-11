import Link from "next/link";
import { ArrowDownUp, ChevronLeft, ChevronRight, ImageOff, Search } from "lucide-react";
import { directory, human, money, date, moment, tableUrl } from "@/lib/admin/directory";
import { Action, Badge } from "./Panel";
import RegionFilter from "./RegionFilter";
import { variantLabel } from "@/lib/variants";
import { BulkToolbar, RowCheck, SelectAll, SelectionScope } from "./ProductSelection";

const stack = (a, b) => (
  <div className="ops-cell">
    <b>{a}</b>
    <small>{b}</small>
  </div>
);
const flag = (visible) => <Badge value={visible ? "VISIBLE" : "HIDDEN"} />;
function columns(resource, level) {
  switch (resource) {
    case "products":
      return [
        [
          "Image",
          "",
          (r) =>
            r.images?.[0] && /^\/(?![\\/])[^\\\s]*$/.test(r.images[0].url) ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img className="ops-thumb" src={r.images[0].url} alt={r.images[0].alt || ""} loading="lazy" />
            ) : (
              <span className="ops-thumb ops-thumb-empty" aria-label="No image">
                <ImageOff size={16} />
              </span>
            ),
        ],
        ["Product", "name", (r) => stack(r.name, r.code || r.slug)],
        ["Category", "", (r) => r.category.name],
        [
          "Sections",
          "",
          (r) =>
            r.sections?.length ? (
              <div className="ops-chips ops-chips-tight">
                {r.sections.map((s) => (
                  <span className="ops-chip" key={s.value.id}>
                    {s.value.value}
                  </span>
                ))}
              </div>
            ) : (
              <span className="ops-weak">—</span>
            ),
        ],
        ["Variants", "", (r) => r._count.variants],
        ["Status", "status", (r) => <Badge value={r.status} />],
      ];
    case "categories":
      return [
        ["Category", "name", (r) => stack(r.name, r.slug)],
        ["Position", "position", (r) => r.position],
        ["Visibility", "", (r) => flag(r.visible)],
      ];
    case "sections":
      return [
        ["Section", "title", (r) => stack(r.title, r.key)],
        ["Position", "position", (r) => r.position],
        ["Visibility", "", (r) => flag(r.visible)],
      ];
    case "banners":
      return [
        ["Campaign", "title", (r) => stack(r.title, r.href)],
        ["Position", "position", (r) => r.position],
        ["Visibility", "", (r) => flag(r.visible)],
      ];
    case "drops":
      return [
        [
          "Release",
          "name",
          (r) =>
            stack(r.name, `${r._count.products} products · ${r._count.subscribers} subscribers`),
        ],
        ["Launch (NPT)", "startsAt", (r) => moment(r.startsAt)],
        ["Window", "", (r) => <Badge value={r.status} />],
        ["Visibility", "", (r) => flag(r.enabled)],
      ];
    case "inventory":
      return [
        ["SKU", "sku", (r) => stack(r.sku, `${r.product.name} · ${variantLabel(r)}`)],
        ["Price", "price", (r) => money(r.price)],
        ["On hand", "stock", (r) => r.stock],
        ["Alert at", "", (r) => r.lowStockThreshold],
        [
          "Signal",
          "",
          (r) => <Badge value={r.stock <= r.lowStockThreshold ? "LOW STOCK" : "IN STOCK"} />,
        ],
      ];
    case "movements":
      return [
        ["Recorded (NPT)", "createdAt", (r) => moment(r.createdAt)],
        ["SKU", "", (r) => <Link href={`/admin/inventory/${r.variant.id}`}>{r.variant.sku}</Link>],
        ["Change", "delta", (r) => `${r.delta > 0 ? "+" : ""}${r.delta}`],
        ["Reason", "reason", (r) => stack(r.reason, r.order?.number || "Manual entry")],
      ];
    case "orders":
      return [
        ["Order", "number", (r) => stack(r.number, r.email)],
        ["Placed", "createdAt", (r) => date(r.createdAt)],
        [
          "Destination",
          "",
          (r) =>
            stack(
              r.addressSnapshot?.district?.name ||
                r.addressSnapshot?.district ||
                `District ${r.districtId}`,
              r.addressSnapshot?.province?.name ||
                r.addressSnapshot?.province ||
                `Province ${r.provinceId}`,
            ),
        ],
        ["Status", "status", (r) => <Badge value={r.status} />],
        ["Total", "total", (r) => money(r.total)],
      ];
    case "customers":
      return [
        ["Customer", "firstName", (r) => stack(`${r.firstName} ${r.lastName}`, r.email)],
        ["Contact", "", (r) => r.phone],
        ["Orders", "", (r) => r._count.orders],
        ["Account", "", (r) => <Badge value={r.isVerified ? "VERIFIED" : "UNVERIFIED"} />],
        ["Joined", "createdAt", (r) => date(r.createdAt)],
      ];
    case "addresses":
      return [
        ["Recipient", "fullName", (r) => stack(r.fullName, r.phone)],
        [
          "Destination",
          "",
          (r) =>
            stack(
              `${r.street}, Ward ${r.ward}`,
              `${r.municipality.name} · ${r.district.name} · ${r.province.name}`,
            ),
        ],
        ["Landmark", "", (r) => r.landmark || "—"],
        ["Customer", "", (r) => <Link href={`/admin/customers/${r.user.id}`}>{r.user.email}</Link>],
      ];
    case "delivery":
      return [
        ["Code", "id", (r) => r.id],
        ["Name", "name", (r) => r.name],
        ...(level === "provinces"
          ? []
          : [["Province", "", (r) => r.province?.name || r.district?.province.name]]),
        ...(level === "municipalities"
          ? [
              ["District", "", (r) => r.district.name],
              ["Type", "", (r) => human(r.municipalityType)],
              ["Wards", "wardCount", (r) => `1–${r.wardCount}`],
            ]
          : []),
      ];
    case "uploads":
      return [
        ["Workbook", "filename", (r) => r.filename],
        ["Committed (NPT)", "createdAt", (r) => moment(r.createdAt)],
        ["Imported", "imported", (r) => r.imported],
        ["Rejected", "rejected", (r) => r.rejected],
      ];
    default:
      return [];
  }
}
function Select({ name, label, options, value, all }) {
  return (
    <label>
      {label}
      <select name={name} defaultValue={value || ""}>
        {all && <option value="">{all}</option>}
        {options.map(([k, t]) => (
          <option key={k} value={k}>
            {t}
          </option>
        ))}
      </select>
    </label>
  );
}
const labeled = (items) => items.map((v) => [v, human(v)]);
export function AdminTable({ resource, data, params, options }) {
  const def = directory[resource],
    level = params.level || "municipalities",
    sort = params.sort || def.sorts[0],
    dir = params.dir || (def.asc ? "asc" : "desc");
  const cols = columns(resource, level),
    detail = !["addresses", "movements", "delivery"].includes(resource);
  const sorts =
    resource === "delivery" && level === "municipalities" ? [...def.sorts, "wardCount"] : def.sorts;
  const pages = Math.max(1, Math.ceil(data.total / data.pageSize)),
    href = (o) => tableUrl(resource, params, o);
  const bulk = resource === "products";
  const card = (
    <section className="ops-card">
      <div className="ops-cardhead">
        <div>
          <p className="ops-label">Records / server index</p>
          <h2>{resource === "uploads" ? "Import history" : def.name}</h2>
        </div>
        <span className="ops-count">{data.total.toLocaleString("en")} records</span>
      </div>
      {resource === "delivery" && (
        <nav className="ops-segment" aria-label="Address level">
          {["provinces", "districts", "municipalities"].map((l) => (
            <Link
              aria-current={level === l ? "page" : undefined}
              key={l}
              href={tableUrl(resource, { level: l })}
            >
              {l}
            </Link>
          ))}
        </nav>
      )}
      <form method="get" action={`/admin/${resource}`} className="ops-filters">
        {["level", "userId", "variantId"]
          .filter((k) => params[k])
          .map((k) => (
            <input key={k} type="hidden" name={k} value={params[k]} />
          ))}
        <label className="ops-search">
          Search
          <div>
            <Search size={16} />
            <input
              name="q"
              maxLength={120}
              defaultValue={params.q}
              placeholder={`Search ${def.name.toLowerCase()}…`}
            />
          </div>
        </label>
        {def.status && (
          <Select
            name="status"
            label="Status"
            all="All statuses"
            value={params.status}
            options={labeled(def.status)}
          />
        )}
        {["banners", "sections", "categories", "drops", "customers"].includes(resource) && (
          <Select
            name="visible"
            label={resource === "customers" ? "Verification" : "Publication"}
            all="Any state"
            value={params.visible}
            options={
              resource === "customers"
                ? [
                    ["1", "Verified"],
                    ["0", "Unverified"],
                  ]
                : [
                    ["1", "Visible"],
                    ["0", "Hidden"],
                  ]
            }
          />
        )}
        {bulk && options.sections?.values.length > 0 && (
          <Select
            name="sectionId"
            label="Homepage section"
            all="Any section"
            value={params.sectionId}
            options={options.sections.values.map((v) => [v.id, v.value])}
          />
        )}
        {["products", "inventory"].includes(resource) && (
          <Select
            name="categoryId"
            label="Category"
            all="All categories"
            value={params.categoryId}
            options={options.categories.map((c) => [c.id, `${"\u00a0\u00a0".repeat(c.depth || 0)}${c.depth ? "└ " : ""}${c.name}`])}
          />
        )}
        {resource === "inventory" && (
          <Select
            name="low"
            label="Stock alert"
            all="All levels"
            options={[["1", "Low stock only"]]}
            value={params.low}
          />
        )}
        {resource === "uploads" && (
          <Select
            name="status"
            label="Report"
            all="All imports"
            options={[["errors", "Has rejected rows"]]}
            value={params.status}
          />
        )}
        {options.provinces && (
          <RegionFilter
            provinces={options.provinces}
            districts={options.districts}
            initial={params}
            showDistrict={resource !== "delivery" || level === "municipalities"}
          />
        )}
        <Select name="sort" label="Sort by" value={sort} options={labeled(sorts)} />
        <Select
          name="dir"
          label="Direction"
          value={dir}
          options={[
            ["asc", "Ascending"],
            ["desc", "Descending"],
          ]}
        />
        <Select
          name="pageSize"
          label="Page size"
          value={data.pageSize}
          options={[...new Set([10, 20, 50, 100, data.pageSize])]
            .sort((a, b) => a - b)
            .map((n) => [n, n])}
        />
        <button className="ops-btn ops-primary">Apply</button>
        <Link className="ops-link" href={`/admin/${resource}`}>
          Reset
        </Link>
        {bulk && <BulkToolbar />}
      </form>
      {data.rows.length ? (
        <div className="ops-scroll" tabIndex={0} role="region" aria-label={`${def.name} results`}>
          <table>
            <thead>
              <tr>
                {bulk && (
                  <th className="ops-select-cell">
                    <SelectAll />
                  </th>
                )}
                {cols.map(([label, key]) => (
                  <th
                    key={label}
                    aria-sort={
                      key === sort ? (dir === "asc" ? "ascending" : "descending") : undefined
                    }
                  >
                    {key ? (
                      <Link
                        href={href({
                          sort: key,
                          dir: key === sort && dir === "asc" ? "desc" : "asc",
                          page: 1,
                        })}
                      >
                        {label} <ArrowDownUp size={12} />
                      </Link>
                    ) : (
                      label
                    )}
                  </th>
                ))}
                {detail && <th>Action</th>}
              </tr>
            </thead>
            <tbody>
              {data.rows.map((r) => (
                <tr key={r.id}>
                  {bulk && (
                    <td className="ops-select-cell" data-label="Select">
                      <RowCheck id={r.id} name={r.name} />
                    </td>
                  )}
                  {cols.map(([label, , cell]) => (
                    <td key={label} data-label={label}>
                      {cell(r)}
                    </td>
                  ))}
                  {detail && (
                    <td>
                      <Action href={`/admin/${resource}/${r.id}`}>
                        {def.create || resource === "inventory" ? "Edit" : "View"}
                      </Action>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="ops-empty">
          No matching records on this page. Try another filter or return to page one.
        </p>
      )}
      <footer className="ops-pager">
        <span>
          Page {data.page} / {pages}
          {params.userId && ` · Customer #${params.userId}`}
          {params.variantId && ` · SKU #${params.variantId}`}
        </span>
        <div>
          {data.page > 1 && (
            <Link className="ops-btn" href={href({ page: Math.min(data.page - 1, pages) })}>
              <ChevronLeft size={15} />
              Previous
            </Link>
          )}
          {data.page < pages && (
            <Link className="ops-btn" href={href({ page: data.page + 1 })}>
              Next
              <ChevronRight size={15} />
            </Link>
          )}
        </div>
      </footer>
    </section>
  );
  return bulk ? (
    <SelectionScope
      key={data.rows.map((r) => r.id).join("-")}
      ids={data.rows.map((r) => r.id)}
      sections={options.sections}
    >
      {card}
    </SelectionScope>
  ) : (
    card
  );
}
