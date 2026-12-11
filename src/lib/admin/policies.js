import { z } from "zod";
import { FormValidation, formValidation } from "../validation/formValidation.js";

const int = z.number().int().min(0).max(2147483647);
const id = int.min(1);
const short = z.string().trim().min(1).max(191);
const optional = z.string().trim().max(191).nullish();
const slug = short.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use a lowercase, hyphen-separated slug");
const local = z
  .string()
  .trim()
  .max(191)
  .regex(
    /^\/(?!\/)(?!.*(?:\\|[\x00-\x20]|\.\.))[\w/.#?=&%-]*$/,
    "Choose a local URL starting with /",
  );
const image = z.union([local, z.literal("")]).nullish();
const time = z.string().datetime({ offset: true });
export const statusList = [
  "PENDING_PAYMENT",
  "CONFIRMED",
  "PACKED",
  "SHIPPED",
  "DELIVERED",
  "CANCELLED",
  "REFUNDED",
];
export const statusSteps = {
  PENDING_PAYMENT: [],
  CONFIRMED: ["PACKED", "CANCELLED"],
  PACKED: ["SHIPPED", "CANCELLED"],
  SHIPPED: ["DELIVERED"],
  DELIVERED: [],
  CANCELLED: [],
  REFUNDED: [],
};
const gallery = z.array(z.object({ url: local, alt: short })).max(12);
const code = z
  .string()
  .trim()
  .toUpperCase()
  .max(32)
  .regex(/^(?:[A-Z0-9]+(?:-[A-Z0-9]+)*)?$/, "Use letters, digits and single hyphens")
  .nullish();
export const variantSchema = z.object({
  id: id.optional(),
  sku: short,
  price: id,
  stock: int,
  lowStockThreshold: int.default(3),
  options: z
    .array(z.object({ attributeId: id, valueId: id }))
    .min(1)
    .max(8),
  image,
  images: gallery.default([]),
  updatedAt: time.optional(),
});
const schemas = {
  products: z.object({
    name: short,
    slug,
    categoryId: id,
    description: z.string().trim().min(1).max(16000),
    status: z.enum(["ACTIVE", "DRAFT", "ARCHIVED"]),
    seoTitle: optional,
    seoDescription: optional,
    updatedAt: time.optional(),
    images: gallery,
    variants: z.array(variantSchema).min(1).max(250),
  }),
  categories: z.object({
    name: short,
    slug,
    code,
    description: z.string().trim().max(8000).nullish(),
    image,
    banner: image,
    parentId: id.nullish(),
    position: int,
    visible: z.boolean(),
  }),
  attributes: z.object({
    name: z.string().trim().min(1).max(100),
    position: int,
  }),
  attributeValues: z.object({
    attributeId: id,
    value: z.string().trim().min(1).max(100),
    position: int,
  }),
  banners: z.object({
    title: short,
    subtitle: optional,
    image,
    href: local,
    position: int,
    visible: z.boolean(),
  }),
  sections: z.object({
    key: z.enum(["collections", "catalog", "drops"]),
    title: short,
    position: int,
    visible: z.boolean(),
  }),
  drops: z
    .object({
      name: short,
      description: z.string().max(8000).nullish(),
      banner: image,
      startsAt: time,
      endsAt: time.nullish(),
      enabled: z.boolean(),
      productIds: z.array(id).max(500),
    })
    .refine((v) => !v.endsAt || Date.parse(v.endsAt) > Date.parse(v.startsAt), {
      path: ["endsAt"],
      message: "The end must follow the start",
    }),
  inventory: z.object({ stock: int, lowStockThreshold: int, reason: short, updatedAt: time }),
  orders: z.object({
    status: z.enum(statusList),
    expectedStatus: z.enum(statusList),
    note: optional,
  }),
};

/** Reuse the same policy object in admin forms and APIs. @param {string} resource @returns {FormValidation} */
export function adminPolicy(resource) {
  return new FormValidation((input, report) => {
    if (resource === "products") {
      const { errors } = formValidation.adminProduct.validate(input);
      for (const [key, messages] of Object.entries(errors)) report(key, messages);
    }
    const r = schemas[resource].safeParse(input);
    if (!r.success)
      for (const issue of r.error.issues)
        report(
          issue.path.join(".") || "_form",
          `${issue.path.join(".") || "Form"}: ${issue.message}`,
        );
  });
}
/** Return whitelisted, normalized data only. Call after adminPolicy.validate. @param {string} resource @param {object} input */
export function adminData(resource, input) {
  return schemas[resource].parse(input);
}

export const resources = [
  "products",
  "categories",
  "attributes",
  "attributeValues",
  "inventory",
  "movements",
  "orders",
  "customers",
  "drops",
  "banners",
  "sections",
  "delivery",
  "addresses",
  "uploads",
];
const queryInt = z.coerce.number().int().positive().max(2147483647);
export const listQuery = z
  .object({
    q: z.string().trim().max(120).default(""),
    page: queryInt.max(100000).default(1),
    pageSize: queryInt.max(100).default(20),
    sort: z.string().max(40).optional(),
    dir: z.enum(["asc", "desc"]).default("desc"),
    status: z.string().max(40).optional(),
    categoryId: queryInt.optional(),
    attributeId: queryInt.optional(),
    /** Products placed in this homepage section (a "Product Section" value). */
    sectionId: queryInt.optional(),
    provinceId: queryInt.optional(),
    districtId: queryInt.optional(),
    userId: queryInt.optional(),
    variantId: queryInt.optional(),
    level: z.enum(["provinces", "districts", "municipalities"]).default("municipalities"),
    low: z.enum(["1", "0"]).optional(),
    visible: z.enum(["1", "0"]).optional(),
  })
  .strict();
export const idSchema = queryInt;
export const chartQuery = z
  .object({ from: z.string().date().optional(), to: z.string().date().optional() })
  .strict();
/** Resolve the drop at an instant; UTC dates from the DB are authoritative. @param {object} drop @param {number} now */
export function dropStatus(drop, now = Date.now()) {
  return new Date(drop.startsAt).getTime() > now
    ? "UPCOMING"
    : drop.endsAt && new Date(drop.endsAt).getTime() <= now
      ? "PAST"
      : "LIVE";
}
/** Format an immutable order address without consulting mutable reference data. @param {object} a */
export function addressLines(a = {}) {
  const label = (value) => (typeof value === "string" ? value : value?.name);
  return [
    a.fullName,
    a.phone || [a.countryCode, a.number].filter(Boolean).join(" "),
    [a.street, a.ward && `Ward ${a.ward}`, label(a.municipalityName || a.municipality)]
      .filter(Boolean)
      .join(", "),
    [label(a.districtName || a.district), label(a.provinceName || a.province), "Nepal"]
      .filter(Boolean)
      .join(", "),
    a.landmark && `Landmark: ${a.landmark}`,
  ].filter(Boolean);
}
