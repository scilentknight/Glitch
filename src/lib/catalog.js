import { unstable_cache } from "next/cache";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "./prisma.js";
import { editorialImage, dropStatus } from "../components/store/format.js";

const category = { select: { id: true, name: true, slug: true } };
const select = {
  id: true,
  slug: true,
  name: true,
  description: true,
  seoTitle: true,
  seoDescription: true,
  option1Name: true,
  option2Name: true,
  categoryId: true,
  category,
  images: { select: { url: true, alt: true }, orderBy: { position: "asc" } },
  variants: {
    select: {
      id: true,
      sku: true,
      color: true,
      size: true,
      price: true,
      stock: true,
      lowStockThreshold: true,
    },
    orderBy: { id: "asc" },
  },
};
const listed = { status: "ACTIVE", deletedAt: null, category: { visible: true } };
const text = z.string().trim().min(1).max(191).optional();
const price = z.coerce.number().int().nonnegative().max(2147483647).optional();
export const catalogQuery = z
  .object({
    q: z.string().trim().min(1).max(100).optional(),
    category: text,
    color: text,
    size: text,
    minPrice: price,
    maxPrice: price,
    inStock: z.enum(["1"]).optional(),
    drop: z.coerce.number().int().positive().max(2147483647).optional(),
    page: z.coerce.number().int().min(1).max(10000).default(1),
    sort: z.enum(["newest", "price-asc", "price-desc"]).default("newest"),
  })
  .refine((v) => v.minPrice === undefined || v.maxPrice === undefined || v.minPrice <= v.maxPrice, {
    path: ["maxPrice"],
    message: "Maximum price must be at least the minimum price.",
  });
const normalizeProduct = (p) => ({
  ...p,
  images: p.images.map((i) => ({ ...i, url: editorialImage(i.url) })).filter((i) => i.url),
});
export const pageSize = 12;
/** Read one page sorted by the minimum price of matching variants; SQL values are bound parameters.
 * @param {object} query @returns {Promise<{products:object[],total:number,page:number}>} */
export const listProducts = unstable_cache(
  async (query = {}) => {
    const { q, category, color, size, minPrice, maxPrice, page, sort, inStock, drop } =
      catalogQuery.parse(query);
    const predicates = [Prisma.sql`p.status='ACTIVE' AND p.deletedAt IS NULL AND c.visible=true`];
    if (q) {
      const prefix = q.replace(/[\\_%]/g, "\\$&") + "%";
      predicates.push(
        Prisma.sql`(p.name LIKE ${prefix} OR c.name LIKE ${prefix} OR v.sku LIKE ${prefix})`,
      );
    }
    if (category) predicates.push(Prisma.sql`c.slug=${category}`);
    if (size) predicates.push(Prisma.sql`v.size=${size}`);
    if (color) predicates.push(Prisma.sql`v.color=${color}`);
    if (inStock) predicates.push(Prisma.sql`v.stock>0`);
    if (drop)
      predicates.push(
        Prisma.sql`EXISTS (SELECT 1 FROM DropProduct dp JOIN \`Drop\` d ON d.id=dp.dropId WHERE dp.productId=p.id AND d.enabled=true AND d.startsAt<=UTC_TIMESTAMP(3) AND dp.dropId=${drop})`,
      );
    if (minPrice !== undefined) predicates.push(Prisma.sql`v.price >= ${minPrice}`);
    if (maxPrice !== undefined) predicates.push(Prisma.sql`v.price <= ${maxPrice}`);
    const from = Prisma.sql`FROM Product p JOIN Category c ON c.id=p.categoryId JOIN Variant v ON v.productId=p.id WHERE ${Prisma.join(predicates, " AND ")}`;
    const order =
      sort === "newest"
        ? Prisma.sql`p.createdAt DESC,p.id DESC`
        : sort === "price-asc"
          ? Prisma.sql`MIN(v.price) ASC,p.id DESC`
          : Prisma.sql`MIN(v.price) DESC,p.id DESC`;
    const [results, [count]] = await Promise.all([
      prisma.$queryRaw`SELECT p.id,MIN(v.price) AS displayPrice ${from} GROUP BY p.id,p.createdAt ORDER BY ${order} LIMIT 12 OFFSET ${(page - 1) * pageSize}`,
      prisma.$queryRaw`SELECT COUNT(DISTINCT p.id) AS total ${from}`,
    ]);
    const data = await prisma.product.findMany({
      where: { id: { in: results.map((r) => r.id) }, ...listed },
      select,
    });
    const byId = new Map(data.map((p) => [p.id, p]));
    return {
      products: results.flatMap((r) =>
        byId.has(r.id)
          ? [{ ...normalizeProduct(byId.get(r.id)), displayPrice: Number(r.displayPrice) }]
          : [],
      ),
      page,
      pageSize,
      total: Number(count.total),
    };
  },
  ["catalog-pages-v2"],
  { revalidate: 60, tags: ["catalog"] },
);

/** @param {string} slug @returns {Promise<object|null>} */
export const getProduct = unstable_cache(
  async (slug) => {
    const p = await prisma.product.findFirst({ where: { slug, ...listed }, select });
    return p ? normalizeProduct(p) : null;
  },
  ["product-v2"],
  { revalidate: 60, tags: ["catalog"] },
);

export const getCategories = unstable_cache(
  async () => {
    const rows = await prisma.category.findMany({
      where: { visible: true },
      orderBy: [{ position: "asc" }, { id: "asc" }],
      select: {
        ...category.select,
        _count: { select: { products: { where: { status: "ACTIVE", deletedAt: null } } } },
        products: {
          where: { status: "ACTIVE", deletedAt: null, images: { some: {} } },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          take: 1,
          select: {
            images: { orderBy: { position: "asc" }, take: 1, select: { url: true, alt: true } },
          },
        },
      },
    });
    return rows.map(({ products, _count, ...c }) => ({
      ...c,
      count: _count.products,
      image: editorialImage(products[0]?.images[0]?.url),
      alt: products[0]?.images[0]?.alt || c.name,
    }));
  },
  ["catalog-categories-v1"],
  { revalidate: 60, tags: ["catalog"] },
);

/** Global lists keep options available across pages, rather than deriving them from 12 products. */
export const getFacets = unstable_cache(
  async () => {
    const [colors, sizes] = await Promise.all(
      ["color", "size"].map((key) =>
        prisma.variant.groupBy({
          by: [key],
          where: { product: listed },
          orderBy: { [key]: "asc" },
        }),
      ),
    );
    return { colors: colors.map((x) => x.color), sizes: sizes.map((x) => x.size) };
  },
  ["catalog-facets-v1"],
  { revalidate: 60, tags: ["catalog"] },
);

const dropSelect = {
  id: true,
  name: true,
  description: true,
  banner: true,
  startsAt: true,
  endsAt: true,
  products: {
    where: { product: listed },
    take: 4,
    orderBy: { productId: "asc" },
    select: { productId: true, product: { select: { name: true, slug: true } } },
  },
};
const readyDrop = (d, now) => ({
  ...d,
  banner: editorialImage(d.banner) || null,
  startsAt: d.startsAt.toISOString(),
  endsAt: d.endsAt?.toISOString() ?? null,
  status: dropStatus(d, now).toUpperCase(),
});
const dropWhere = (status, now) => ({
  enabled: true,
  ...(status === "UPCOMING"
    ? { startsAt: { gt: now } }
    : status === "LIVE"
      ? { startsAt: { lte: now }, OR: [{ endsAt: null }, { endsAt: { gt: now } }] }
      : status === "PAST"
        ? { endsAt: { lte: now } }
        : {}),
});
export const dropQuery = z.object({
  status: z.enum(["LIVE", "UPCOMING", "PAST"]).optional(),
  page: z.coerce.number().int().min(1).max(10000).default(1),
});
/** Query against the current instant, not a stored status. @param {object} [query] */
export async function getDropPage(query = {}) {
  const { status, page } = dropQuery.parse(query),
    now = new Date(),
    where = dropWhere(status, now);
  const [rows, total, start, end] = await Promise.all([
    prisma.drop.findMany({
      where,
      select: dropSelect,
      take: pageSize,
      skip: (page - 1) * pageSize,
      orderBy: [{ startsAt: status === "UPCOMING" ? "asc" : "desc" }, { id: "desc" }],
    }),
    prisma.drop.count({ where }),
    prisma.drop.findFirst({
      where: { enabled: true, startsAt: { gt: now } },
      orderBy: { startsAt: "asc" },
      select: { startsAt: true },
    }),
    prisma.drop.findFirst({
      where: { enabled: true, endsAt: { gt: now } },
      orderBy: { endsAt: "asc" },
      select: { endsAt: true },
    }),
  ]);
  const nextChange = Math.min(
    start?.startsAt?.getTime() ?? Infinity,
    end?.endsAt?.getTime() ?? Infinity,
  );
  return {
    drops: rows.map((d) => readyDrop(d, +now)),
    page,
    pageSize,
    total,
    nextChange: Number.isFinite(nextChange) ? new Date(nextChange).toISOString() : null,
  };
}
/** The next scheduled campaign and most recently launched campaign need not be on calendar page one. */
async function heroDrops() {
  const now = new Date();
  const results = await Promise.all(
    ["UPCOMING", "LIVE"].map((status) =>
      prisma.drop.findFirst({
        where: dropWhere(status, now),
        select: dropSelect,
        orderBy: [{ startsAt: status === "UPCOMING" ? "asc" : "desc" }, { id: "desc" }],
      }),
    ),
  );
  return results.filter(Boolean).map((d) => readyDrop(d, +now));
}
const homeData = unstable_cache(
  async () => {
    const [categories, banners, sections, { products, total }] = await Promise.all([
      getCategories(),
      prisma.banner.findMany({
        where: { visible: true },
        orderBy: [{ position: "asc" }, { id: "asc" }],
        take: 12,
        select: { id: true, title: true, subtitle: true, image: true, href: true },
      }),
      prisma.homeSection.findMany({
        where: { visible: true },
        orderBy: [{ position: "asc" }, { id: "asc" }],
        select: { key: true, title: true },
      }),
      listProducts({}),
    ]);
    return {
      categories,
      banners: banners.map((b) => ({ ...b, image: editorialImage(b.image) })),
      sections,
      products,
      total,
    };
  },
  ["home-v2"],
  { revalidate: 60, tags: ["catalog"] },
);
/** Compute temporal status outside the content cache. @returns {Promise<object>} */
export async function getHome(calendarQuery = {}) {
  const [data, calendar, featuredDrops] = await Promise.all([
    homeData(),
    getDropPage(calendarQuery),
    heroDrops(),
  ]);
  return { ...data, calendar, featuredDrops, drops: calendar.drops };
}
