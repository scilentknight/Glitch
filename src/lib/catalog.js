import { unstable_cache } from "next/cache";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "./prisma.js";
import { editorialImage, dropStatus } from "../components/store/format.js";
import { descendantIds, flattenTree, reachable } from "./tree.js";
import { SECTION_ATTRIBUTE, sectionTitle } from "./sections.js";

const category = { select: { id: true, name: true, slug: true } };
const select = {
  id: true,
  slug: true,
  name: true,
  code: true,
  description: true,
  seoTitle: true,
  seoDescription: true,
  categoryId: true,
  category,
  images: { select: { url: true, alt: true }, orderBy: { position: "asc" } },
  variants: {
    select: {
      id: true,
      sku: true,
      title: true,
      color: true,
      size: true,
      price: true,
      stock: true,
      lowStockThreshold: true,
      image: true,
      images: { select: { url: true, alt: true }, orderBy: { position: "asc" } },
      options: {
        select: {
          attributeId: true,
          valueId: true,
          attribute: { select: { name: true, position: true } },
          value: { select: { value: true, position: true } },
        },
      },
    },
    orderBy: { id: "asc" },
  },
};

/** Every category once, cached; storefront reachability and subtrees derive from it. */
const categoryIndex = unstable_cache(
  () =>
    prisma.category.findMany({
      orderBy: [{ position: "asc" }, { id: "asc" }],
      select: {
        id: true,
        name: true,
        slug: true,
        code: true,
        description: true,
        image: true,
        banner: true,
        parentId: true,
        visible: true,
      },
    }),
  ["catalog-category-index-v1"],
  { revalidate: 60, tags: ["catalog"] },
);
/** IDs of categories a shopper can reach: visible, under visible ancestors. */
async function openCategoryIds() {
  return reachable(await categoryIndex()).map((c) => c.id);
}
/** Prisma filter for products a shopper may see. */
async function listedWhere() {
  return {
    status: "ACTIVE",
    deletedAt: null,
    categoryId: { in: await openCategoryIds() },
  };
}

const text = z.string().trim().min(1).max(191).optional();
const price = z.coerce.number().int().nonnegative().max(2147483647).optional();
export const catalogQuery = z
  .object({
    q: z.string().trim().min(1).max(100).optional(),
    category: text,
    /** Attribute value IDs, comma separated; values of one attribute match any, attributes all. */
    opt: z
      .string()
      .trim()
      .max(200)
      .regex(/^\d{1,10}(,\d{1,10}){0,19}$/, "Invalid option filter.")
      .optional(),
    /** Legacy label filters, matched against attributes named Color and Size. */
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
const imageList = (list) =>
  list.map((i) => ({ ...i, url: editorialImage(i.url) })).filter((i) => i.url);
/** Flatten option joins into an attribute list on the product and plain ID pairs on variants. */
const normalizeProduct = (p) => {
  const attributes = new Map();
  for (const v of p.variants)
    for (const o of v.options) {
      if (!attributes.has(o.attributeId))
        attributes.set(o.attributeId, {
          id: o.attributeId,
          name: o.attribute.name,
          position: o.attribute.position,
          values: new Map(),
        });
      attributes.get(o.attributeId).values.set(o.valueId, {
        id: o.valueId,
        value: o.value.value,
        position: o.value.position,
      });
    }
  const byPosition = (a, b) => a.position - b.position || a.id - b.id;
  return {
    ...p,
    images: imageList(p.images),
    attributes: [...attributes.values()]
      .sort(byPosition)
      .map((a) => ({
        id: a.id,
        name: a.name,
        values: [...a.values.values()].sort(byPosition).map(({ id, value }) => ({ id, value })),
      })),
    variants: p.variants.map(({ options, image, images, ...v }) => ({
      ...v,
      image: editorialImage(image) || null,
      images: imageList(images),
      options: options.map(({ attributeId, valueId }) => ({ attributeId, valueId })),
    })),
  };
};
/** One EXISTS clause per attribute so a variant must carry a chosen value of every filtered attribute. */
async function optionPredicates(opt, color, size) {
  const out = [];
  if (opt) {
    const ids = [...new Set(opt.split(",").map(Number))];
    const values = await prisma.attributeValue.findMany({
      where: { id: { in: ids } },
      select: { id: true, attributeId: true },
    });
    if (values.length !== ids.length) return [Prisma.sql`FALSE`];
    const groups = new Map();
    for (const v of values) groups.set(v.attributeId, [...(groups.get(v.attributeId) || []), v.id]);
    for (const list of groups.values())
      out.push(
        Prisma.sql`EXISTS (SELECT 1 FROM VariantOption vo WHERE vo.variantId=v.id AND vo.valueId IN (${Prisma.join(list)}))`,
      );
  }
  for (const [name, label] of [
    ["Color", color],
    ["Size", size],
  ])
    if (label)
      out.push(
        Prisma.sql`EXISTS (SELECT 1 FROM VariantOption vo JOIN AttributeValue av ON av.id=vo.valueId JOIN Attribute a ON a.id=vo.attributeId WHERE vo.variantId=v.id AND a.name=${name} AND av.value=${label})`,
      );
  return out;
}
export const pageSize = 12;
/** Read one page sorted by the minimum price of matching variants; SQL values are bound parameters.
 * @param {object} query @returns {Promise<{products:object[],total:number,page:number}>} */
export const listProducts = unstable_cache(
  async (query = {}) => {
    const { q, category, opt, color, size, minPrice, maxPrice, page, sort, inStock, drop } =
      catalogQuery.parse(query);
    const rows = await categoryIndex();
    const open = reachable(rows);
    let scope = open.map((c) => c.id);
    if (category) {
      // A category includes every product filed anywhere beneath it.
      const root = open.find((c) => c.slug === category);
      const allowed = new Set(scope);
      scope = root ? [...descendantIds(open, root.id)].filter((id) => allowed.has(id)) : [];
    }
    const predicates = [
      Prisma.sql`p.status='ACTIVE' AND p.deletedAt IS NULL`,
      scope.length ? Prisma.sql`p.categoryId IN (${Prisma.join(scope)})` : Prisma.sql`FALSE`,
    ];
    if (q) {
      const prefix = q.replace(/[\\_%]/g, "\\$&") + "%";
      predicates.push(
        Prisma.sql`(p.name LIKE ${prefix} OR c.name LIKE ${prefix} OR v.sku LIKE ${prefix} OR p.code LIKE ${prefix})`,
      );
    }
    predicates.push(...(await optionPredicates(opt, color, size)));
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
      where: { id: { in: results.map((r) => r.id) }, ...(await listedWhere()) },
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
  ["catalog-pages-v3"],
  { revalidate: 60, tags: ["catalog"] },
);

/** @param {string} slug @returns {Promise<object|null>} */
export const getProduct = unstable_cache(
  async (slug) => {
    const p = await prisma.product.findFirst({ where: { slug, ...(await listedWhere()) }, select });
    return p ? normalizeProduct(p) : null;
  },
  ["product-v3"],
  { revalidate: 60, tags: ["catalog"] },
);

/**
 * Reachable categories depth-first with `depth`, `path`, `childCount`, a product count that
 * includes subcategories, and a cover image (the category's own, else a product photo).
 */
export const getCategories = unstable_cache(
  async () => {
    const open = reachable(await categoryIndex());
    const ids = open.map((c) => c.id);
    const stats = ids.length
      ? await prisma.category.findMany({
          where: { id: { in: ids } },
          select: {
            id: true,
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
        })
      : [];
    const own = new Map(stats.map((s) => [s.id, s]));
    return flattenTree(open).map((c) => {
      const subtree = [...descendantIds(open, c.id)];
      const photo = subtree.map((id) => own.get(id)?.products[0]?.images[0]).find(Boolean);
      return {
        id: c.id,
        name: c.name,
        slug: c.slug,
        code: c.code,
        description: c.description || "",
        parentId: c.parentId,
        depth: c.depth,
        path: c.path,
        childCount: c.childCount,
        count: subtree.reduce((n, id) => n + (own.get(id)?._count.products || 0), 0),
        image: editorialImage(c.image) || editorialImage(photo?.url),
        banner: editorialImage(c.banner) || null,
        alt: c.image ? c.name : photo?.alt || c.name,
      };
    });
  },
  ["catalog-categories-v2"],
  { revalidate: 60, tags: ["catalog"] },
);

/** Global lists keep options available across pages, rather than deriving them from 12 products. */
export const getFacets = unstable_cache(
  async () => {
    const listed = await listedWhere();
    const attributes = await prisma.attribute.findMany({
      where: { options: { some: { variant: { product: listed } } } },
      orderBy: [{ position: "asc" }, { id: "asc" }],
      select: {
        id: true,
        name: true,
        values: {
          where: { options: { some: { variant: { product: listed } } } },
          orderBy: [{ position: "asc" }, { id: "asc" }],
          select: { id: true, value: true },
        },
      },
    });
    return { attributes };
  },
  ["catalog-facets-v2"],
  { revalidate: 60, tags: ["catalog"] },
);

const dropSelect = (listed) => ({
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
});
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
      select: dropSelect(await listedWhere()),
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
  const now = new Date(),
    listed = await listedWhere();
  const results = await Promise.all(
    ["UPCOMING", "LIVE"].map((status) =>
      prisma.drop.findFirst({
        where: dropWhere(status, now),
        select: dropSelect(listed),
        orderBy: [{ startsAt: status === "UPCOMING" ? "asc" : "desc" }, { id: "desc" }],
      }),
    ),
  );
  return results.filter(Boolean).map((d) => readyDrop(d, +now));
}
/** Homepage sections: values of the "Product Section" attribute that hold at least one
 * listable product with a variant. One query loads every section and its products. */
const sectionLimit = 12;
async function productSections() {
  const listed = await listedWhere();
  const attribute = await prisma.attribute.findFirst({
    where: { name: SECTION_ATTRIBUTE },
    select: {
      values: {
        orderBy: [{ position: "asc" }, { id: "asc" }],
        select: {
          id: true,
          value: true,
          sections: {
            where: { product: { ...listed, variants: { some: {} } } },
            orderBy: [{ createdAt: "desc" }, { productId: "desc" }],
            take: sectionLimit,
            select: { product: { select } },
          },
        },
      },
    },
  });
  return (attribute?.values || [])
    .map((v) => ({
      id: v.id,
      key: `section-${v.id}`,
      value: v.value,
      title: sectionTitle(v.value),
      // The composite primary key already prevents duplicates; the Map is a cheap guarantee.
      products: [...new Map(v.sections.map(({ product }) => [product.id, product])).values()].map(
        (p) => ({
          ...normalizeProduct(p),
          displayPrice: Math.min(...p.variants.map((x) => x.price)),
        }),
      ),
    }))
    .filter((section) => section.products.length > 0);
}

const homeData = unstable_cache(
  async () => {
    const [categories, banners, sections, { products, total }, productGroups] = await Promise.all([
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
      productSections(),
    ]);
    return {
      productSections: productGroups,
      categories,
      banners: banners.map((b) => ({ ...b, image: editorialImage(b.image) })),
      sections,
      products,
      total,
    };
  },
  ["home-v3"],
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
