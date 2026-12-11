import { prisma } from "@/lib/prisma";
import { descendantIds, flattenTree } from "@/lib/tree";
import { SECTION_ATTRIBUTE } from "@/lib/sections";
import { HttpError, parse } from "@/lib/api";
import { listQuery, chartQuery, dropStatus, statusList } from "./policies.js";

const named = { id: true, name: true };
const stamp = { id: true, createdAt: true, updatedAt: true };
const productBase = {
  ...stamp,
  name: true,
  slug: true,
  code: true,
  categoryId: true,
  status: true,
  category: { select: named },
};
const customerSelect = {
  ...stamp,
  firstName: true,
  lastName: true,
  email: true,
  phone: true,
  isVerified: true,
  _count: { select: { orders: true } },
};
const orderSelect = {
  ...stamp,
  number: true,
  email: true,
  total: true,
  status: true,
  shippingMethod: true,
  provinceId: true,
  districtId: true,
  addressSnapshot: true,
};
const dropSelect = {
  ...stamp,
  name: true,
  description: true,
  banner: true,
  enabled: true,
  startsAt: true,
  endsAt: true,
  status: true,
};
const catalogSelect = {
  categories: {
    ...stamp,
    name: true,
    slug: true,
    code: true,
    description: true,
    image: true,
    banner: true,
    parentId: true,
    parent: { select: named },
    visible: true,
    position: true,
    _count: { select: { products: true, children: true } },
  },
  banners: {
    ...stamp,
    title: true,
    subtitle: true,
    image: true,
    href: true,
    visible: true,
    position: true,
  },
  sections: { ...stamp, key: true, title: true, position: true, visible: true },
};
const attributeSelect = {
  ...stamp,
  name: true,
  position: true,
  values: {
    orderBy: [{ position: "asc" }, { id: "asc" }],
    select: { id: true, value: true, position: true, _count: { select: { options: true } } },
  },
  _count: { select: { values: true, options: true } },
};
const valueSelect = {
  ...stamp,
  value: true,
  position: true,
  attributeId: true,
  attribute: { select: named },
  _count: { select: { options: true } },
};
const variants = {
  ...stamp,
  sku: true,
  title: true,
  color: true,
  size: true,
  stock: true,
  price: true,
  lowStockThreshold: true,
};
const contains = (value) => ({ contains: value });
const search = (q, fields) => (q ? { OR: fields.map((field) => ({ [field]: contains(q) })) } : {});
const flag = (value, key) => (value === undefined ? {} : { [key]: value === "1" });
const modelNames = {
  products: "product",
  inventory: "variant",
  orders: "order",
  customers: "user",
  movements: "stockMovement",
  uploads: "uploadLog",
  categories: "category",
  sections: "homeSection",
  drops: "drop",
  banners: "banner",
  addresses: "address",
  attributes: "attribute",
  attributeValues: "attributeValue",
};
/** A category and all of its descendants, so a parent filter includes nested products. */
async function branch(id) {
  const rows = await prisma.category.findMany({ select: { id: true, parentId: true } });
  return [...descendantIds(rows, id)];
}
const by = (value, key) => (value ? { [key]: value } : {});
function status(value, allowed) {
  if (value && !allowed.includes(value))
    throw new HttpError(422, "Unknown status", { status: ["Unknown status"] });
  return by(value, "status");
}

/** Return a bounded, server-sorted table page. @param {string} resource @param {object} params */
export async function listAdmin(resource, params) {
  const p = parse(listQuery, params);
  const { q } = p;
  let model = modelNames[resource],
    where = {},
    select,
    sorts = [],
    defaultSort = "createdAt";
  switch (resource) {
    case "products":
      where = {
        deletedAt: null,
        ...(p.categoryId ? { categoryId: { in: await branch(p.categoryId) } } : {}),
        ...status(p.status, ["ACTIVE", "DRAFT", "ARCHIVED"]),
        ...(p.sectionId ? { sections: { some: { valueId: p.sectionId } } } : {}),
        ...(q
          ? {
              OR: [
                { name: contains(q) },
                { slug: contains(q) },
                { code: contains(q) },
                { variants: { some: { sku: contains(q) } } },
              ],
            }
          : {}),
      };
      select = {
        ...productBase,
        images: { orderBy: { position: "asc" }, take: 1, select: { url: true, alt: true } },
        sections: {
          orderBy: [{ value: { position: "asc" } }, { valueId: "asc" }],
          select: { value: { select: { id: true, value: true } } },
        },
        _count: { select: { variants: true } },
      };
      sorts = ["name", "status", "createdAt", "updatedAt"];
      break;
    case "categories":
    case "banners":
    case "sections":
      select = catalogSelect[resource];
      where = {
        ...flag(p.visible, "visible"),
        ...search(q, resource === "categories" ? ["name", "slug", "code"] : ["title"]),
      };
      sorts = ["position", "createdAt", resource === "categories" ? "name" : "title"];
      defaultSort = "position";
      break;
    case "attributes":
      where = search(q, ["name"]);
      select = attributeSelect;
      sorts = ["position", "name", "createdAt"];
      defaultSort = "position";
      break;
    case "attributeValues":
      where = { ...by(p.attributeId, "attributeId"), ...search(q, ["value"]) };
      select = valueSelect;
      sorts = ["position", "value", "createdAt"];
      defaultSort = "position";
      break;
    case "inventory":
      where = {
        product: {
          deletedAt: null,
          ...(p.categoryId ? { categoryId: { in: await branch(p.categoryId) } } : {}),
        },
        ...(p.low === "1" ? { stock: { lte: prisma.variant.fields.lowStockThreshold } } : {}),
        ...(q ? { OR: [{ sku: contains(q) }, { product: { name: contains(q) } }] } : {}),
      };
      select = { ...variants, product: { select: named } };
      sorts = ["sku", "stock", "price", "updatedAt", "createdAt"];
      defaultSort = "stock";
      break;
    case "movements":
      where = {
        ...by(p.variantId, "variantId"),
        ...(q ? { OR: [{ reason: contains(q) }, { variant: { sku: contains(q) } }] } : {}),
      };
      select = {
        ...stamp,
        delta: true,
        reason: true,
        variant: { select: { id: true, sku: true } },
        order: { select: { number: true } },
      };
      sorts = ["delta", "createdAt", "reason"];
      break;
    case "orders":
      where = {
        ...search(q, ["number", "email"]),
        ...status(p.status, statusList),
        ...by(p.userId, "userId"),
        ...by(p.provinceId, "provinceId"),
        ...by(p.districtId, "districtId"),
      };
      select = orderSelect;
      sorts = ["number", "createdAt", "total", "status"];
      break;
    case "customers":
      where = {
        role: "CUSTOMER",
        deletedAt: null,
        ...search(q, ["email", "firstName", "lastName", "phone"]),
        ...flag(p.visible, "isVerified"),
      };
      select = customerSelect;
      sorts = ["firstName", "lastName", "email", "createdAt"];
      break;
    case "drops": {
      const now = new Date();
      const filters = {
        UPCOMING: { startsAt: { gt: now } },
        LIVE: { startsAt: { lte: now }, OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
        PAST: { endsAt: { lte: now } },
      };
      status(p.status, Object.keys(filters));
      where = { AND: [search(q, ["name"]), filters[p.status] || {}, flag(p.visible, "enabled")] };
      select = { ...dropSelect, _count: { select: { products: true, subscribers: true } } };
      sorts = ["startsAt", "name", "createdAt"];
      defaultSort = "startsAt";
      break;
    }
    case "addresses":
      where = {
        ...by(p.userId, "userId"),
        ...by(p.provinceId, "provinceId"),
        ...by(p.districtId, "districtId"),
        ...(q
          ? {
              OR: [
                ...["fullName", "street", "phone"].map((k) => ({ [k]: contains(q) })),
                { user: { email: contains(q) } },
                { municipality: { name: contains(q) } },
              ],
            }
          : {}),
      };
      select = {
        ...stamp,
        fullName: true,
        phone: true,
        street: true,
        ward: true,
        landmark: true,
        user: { select: { id: true, email: true } },
        province: { select: named },
        district: { select: named },
        municipality: { select: named },
      };
      sorts = ["createdAt", "fullName", "ward", "updatedAt"];
      break;
    case "delivery":
      model = { provinces: "province", districts: "district", municipalities: "municipality" }[
        p.level
      ];
      where = {
        ...search(q, ["name"]),
        ...(p.level === "districts" ? by(p.provinceId, "provinceId") : {}),
        ...(p.level === "municipalities"
          ? {
              ...by(p.districtId, "districtId"),
              ...(p.provinceId ? { district: { provinceId: p.provinceId } } : {}),
            }
          : {}),
      };
      select =
        p.level === "provinces"
          ? named
          : p.level === "districts"
            ? { ...named, province: { select: named } }
            : {
                ...named,
                municipalityType: true,
                wardCount: true,
                district: { select: { ...named, province: { select: named } } },
              };
      sorts = ["name", "id", ...(p.level === "municipalities" ? ["wardCount"] : [])];
      defaultSort = "name";
      break;
    case "uploads":
      where = {
        ...search(q, ["filename"]),
        ...(p.status === "errors" ? { rejected: { gt: 0 } } : {}),
      };
      select = { ...stamp, filename: true, imported: true, rejected: true };
      sorts = ["filename", "imported", "rejected", "createdAt"];
      break;
    default:
      throw new HttpError(404, "Unknown admin resource");
  }
  const key = p.sort || defaultSort,
    dir = p.dir;
  if (!sorts.includes(key))
    throw new HttpError(422, "Unsupported sort", { sort: [`Choose ${sorts.join(", ")}`] });
  const [total, rows] = await prisma.$transaction([
    prisma[model].count({ where }),
    prisma[model].findMany({
      where,
      select,
      orderBy: key === "id" ? { id: dir } : [{ [key]: dir }, { id: dir }],
      skip: (p.page - 1) * p.pageSize,
      take: p.pageSize,
    }),
  ]);
  return {
    rows: resource === "drops" ? rows.map((d) => ({ ...d, status: dropStatus(d) })) : rows,
    total,
    page: p.page,
    pageSize: p.pageSize,
  };
}

/** Fetch a single editable record; never include password hashes or guest capabilities. @param {string} resource @param {number} id */
export async function readAdmin(resource, id) {
  const specs = {
    products: {
      ...productBase,
      description: true,
      seoTitle: true,
      seoDescription: true,
      images: { orderBy: { position: "asc" }, select: { url: true, alt: true } },
      variants: {
        orderBy: { id: "asc" },
        select: {
          ...variants,
          image: true,
          optionKey: true,
          options: { select: { attributeId: true, valueId: true } },
          images: { orderBy: { position: "asc" }, select: { url: true, alt: true } },
        },
      },
    },
    attributes: attributeSelect,
    attributeValues: valueSelect,
    ...catalogSelect,
    drops: { ...dropSelect, products: { select: { productId: true, product: { select: named } } } },
    inventory: { ...variants, product: { select: named } },
    customers: customerSelect,
    uploads: { ...stamp, filename: true, imported: true, rejected: true, details: true },
    orders: {
      ...orderSelect,
      subtotal: true,
      discount: true,
      shipping: true,
      items: {
        select: {
          id: true,
          name: true,
          sku: true,
          color: true,
          size: true,
          options: true,
          price: true,
          quantity: true,
        },
      },
      events: {
        orderBy: { createdAt: "asc" },
        select: { status: true, note: true, createdAt: true },
      },
      payments: {
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          transactionUuid: true,
          provider: true,
          amount: true,
          status: true,
          refId: true,
          createdAt: true,
        },
      },
    },
  };
  if (!Object.hasOwn(specs, resource)) throw new HttpError(404, "Unknown detail resource");
  const data = await prisma[modelNames[resource]].findFirst({
    where: {
      id,
      ...(resource === "products" ? { deletedAt: null } : {}),
      ...(resource === "customers" ? { role: "CUSTOMER", deletedAt: null } : {}),
    },
    select: specs[resource],
  });
  if (!data) throw new HttpError(404, "Record not found");
  return resource === "drops"
    ? { ...data, status: dropStatus(data), productIds: data.products.map((v) => v.productId) }
    : data;
}

/** Daily Nepal-local sales window, inclusive dates, UTC persisted times and bounded series. @param {object} params */
export async function dashboard(params) {
  const p = parse(chartQuery, params),
    day = 86400000,
    offset = 20700000;
  const today = new Date(Date.now() + offset).toISOString().slice(0, 10);
  const to = new Date(`${p.to || today}T18:15:00Z`),
    from = p.from ? new Date(`${p.from}T00:00:00+05:45`) : new Date(+to - 30 * day);
  const days = (to - from) / day;
  if (!Number.isInteger(days) || days < 1 || days > 366)
    throw new HttpError(422, "Select between 1 and 366 days", {
      from: ["Start must precede end by at most 366 days"],
    });
  const [series, lowStock, best] = await Promise.all([
    prisma.$queryRaw`SELECT DATE_FORMAT(DATE_ADD(createdAt,INTERVAL 345 MINUTE),'%Y-%m-%d') AS day,
      COUNT(*) AS orders, SUM(CASE WHEN status IN ('CONFIRMED','PACKED','SHIPPED','DELIVERED') THEN total ELSE 0 END) AS revenue,
      SUM(CASE WHEN status IN ('CONFIRMED','PACKED','SHIPPED','DELIVERED') THEN 1 ELSE 0 END) AS sales
      FROM \`Order\` WHERE createdAt >= ${from} AND createdAt < ${to} GROUP BY day ORDER BY day`,
    prisma.variant.count({
      where: {
        stock: { lte: prisma.variant.fields.lowStockThreshold },
        product: { deletedAt: null },
      },
    }),
    prisma.orderItem.aggregate({
      where: {
        order: {
          createdAt: { gte: from, lt: to },
          status: { in: ["CONFIRMED", "PACKED", "SHIPPED", "DELIVERED"] },
        },
      },
      _sum: { quantity: true },
    }),
  ]);
  const byDay = new Map(
    series.map((v) => [
      v.day,
      { day: v.day, orders: Number(v.orders), revenue: Number(v.revenue), sales: Number(v.sales) },
    ]),
  );
  const rows = Array.from({ length: days }, (_, i) => {
    const d = new Date(+from + offset + i * day).toISOString().slice(0, 10);
    return byDay.get(d) || { day: d, orders: 0, revenue: 0, sales: 0 };
  });
  return {
    rows,
    orders: rows.reduce((a, v) => a + v.orders, 0),
    sales: rows.reduce((a, v) => a + v.sales, 0),
    revenue: rows.reduce((a, v) => a + v.revenue, 0),
    units: best._sum.quantity || 0,
    lowStock,
  };
}

/** Every category for tree views and hierarchical selectors (bounded; categories are few). */
export async function categoryRows() {
  const rows = await prisma.category.findMany({
    select: catalogSelect.categories,
    orderBy: [{ position: "asc" }, { id: "asc" }],
    take: 5000,
  });
  return flattenTree(rows);
}

/** Attribute types with their ordered values, for the variant builder. */
export function attributeCatalog() {
  return prisma.attribute.findMany({
    // Homepage placement is managed from the product list, not as a variant option.
    where: { name: { not: SECTION_ATTRIBUTE } },
    orderBy: [{ position: "asc" }, { id: "asc" }],
    select: {
      id: true,
      name: true,
      position: true,
      values: {
        orderBy: [{ position: "asc" }, { id: "asc" }],
        select: { id: true, value: true, position: true },
      },
    },
  });
}
