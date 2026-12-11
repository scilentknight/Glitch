// Public labels and allowed table controls. Data queries still enforce their own allowlists.
export const directory = {
  products: {
    name: "Products",
    one: "product",
    group: "Merchandising",
    intro: "Manage the catalog, product stories, variant pricing and editorial imagery.",
    create: true,
    sorts: ["createdAt", "updatedAt", "name", "status"],
    status: ["ACTIVE", "DRAFT", "ARCHIVED"],
  },
  categories: {
    name: "Categories",
    one: "category",
    group: "Merchandising",
    intro: "Arrange the category tree, its imagery and which branches shoppers see.",
    create: true,
    sorts: ["position", "name", "createdAt"],
    asc: true,
  },
  attributes: {
    name: "Attributes",
    one: "attribute",
    group: "Merchandising",
    intro: "Define attribute types such as Size or Color and the values products can use.",
    custom: true,
    sorts: ["position", "name", "createdAt"],
    asc: true,
  },
  drops: {
    name: "Drops",
    one: "drop",
    group: "Merchandising",
    intro: "Schedule limited releases and curate the products attached to each launch.",
    create: true,
    sorts: ["startsAt", "name", "createdAt"],
    status: ["UPCOMING", "LIVE", "PAST"],
  },
  inventory: {
    name: "Stock control",
    one: "stock record",
    group: "Merchandising",
    intro: "Review counts at SKU level and set the threshold for each low-stock alert.",
    sorts: ["stock", "sku", "price", "updatedAt", "createdAt"],
    asc: true,
  },
  movements: {
    name: "Stock ledger",
    one: "movement",
    group: "Merchandising",
    intro: "Trace adjustments, settled sales and releases back to their source.",
    sorts: ["createdAt", "reason", "delta"],
  },
  uploads: {
    name: "Excel intake",
    one: "import",
    group: "Merchandising",
    intro: "Stage a workbook, review each row, then commit valid SKUs to the catalog.",
    sorts: ["createdAt", "filename", "imported", "rejected"],
  },
  orders: {
    name: "Orders",
    one: "order",
    group: "Fulfillment",
    intro: "Track fulfillment by destination, issue invoices and update the dispatch timeline.",
    sorts: ["createdAt", "number", "status", "total"],
    status: [
      "PENDING_PAYMENT",
      "CONFIRMED",
      "PACKED",
      "SHIPPED",
      "DELIVERED",
      "CANCELLED",
      "REFUNDED",
    ],
  },
  customers: {
    name: "Customers",
    one: "customer",
    group: "Fulfillment",
    intro: "Look up a customer, verify their contact details and inspect their order history.",
    sorts: ["createdAt", "firstName", "lastName", "email"],
  },
  addresses: {
    name: "Saved addresses",
    one: "address",
    group: "Fulfillment",
    intro: "Browse customer address books by recipient, contact number or delivery region.",
    sorts: ["createdAt", "fullName", "ward", "updatedAt"],
  },
  delivery: {
    name: "Delivery directory",
    one: "place",
    group: "Fulfillment",
    intro: "Search Nepal’s provinces, districts and municipalities and check valid ward ranges.",
    sorts: ["name", "id"],
    asc: true,
  },
  sections: {
    name: "Home sections",
    one: "section",
    group: "Publishing",
    intro: "Choose the homepage sequence, section titles and publication state.",
    create: true,
    sorts: ["position", "title", "createdAt"],
    asc: true,
  },
  banners: {
    name: "Campaign banners",
    one: "banner",
    group: "Publishing",
    intro: "Control editorial imagery, messaging and destinations for homepage campaigns.",
    create: true,
    sorts: ["position", "title", "createdAt"],
    asc: true,
  },
};
export const human = (value) =>
  String(value ?? "")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/^./, (s) => s.toUpperCase());
export const money = (paisa) =>
  `Rs. ${new Intl.NumberFormat("en-NP", { maximumFractionDigits: 2 }).format(Number(paisa) / 100)}`;
export const date = (value) =>
  value
    ? new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "Asia/Kathmandu" }).format(
        new Date(value),
      )
    : "—";
export const moment = (value) =>
  value
    ? new Intl.DateTimeFormat("en-GB", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "Asia/Kathmandu",
      }).format(new Date(value))
    : "—";
export function tableUrl(resource, params = {}, overrides = {}) {
  const search = new URLSearchParams(
    Object.entries({ ...params, ...overrides }).filter(
      ([, v]) => v !== undefined && v !== null && v !== "",
    ),
  );
  return `/admin/${resource}${search.size ? `?${search}` : ""}`;
}
