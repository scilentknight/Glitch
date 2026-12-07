import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/prisma";
import { env } from "@/lib/env";

export const dynamic = "force-dynamic";
const links = unstable_cache(
  async () => {
    const [products, categories] = await Promise.all([
      prisma.product.findMany({
        where: { status: "ACTIVE", deletedAt: null, category: { visible: true } },
        select: { slug: true, updatedAt: true },
        orderBy: { id: "asc" },
      }),
      prisma.category.findMany({
        where: { visible: true },
        select: { slug: true, updatedAt: true },
        orderBy: { position: "asc" },
      }),
    ]);
    const absolute = (path) => new URL(path, env.NEXT_PUBLIC_APP_URL).href;
    return [
      ...["/", "/shop", "/collections", "/drops"].map((path) => ({
        url: absolute(path),
        priority: path === "/" ? 1 : 0.85,
        changeFrequency: "daily",
      })),
      ...categories.map((c) => ({
        url: absolute(`/shop?category=${encodeURIComponent(c.slug)}`),
        lastModified: c.updatedAt.toISOString(),
      })),
      ...products.map((p) => ({
        url: absolute(`/products/${encodeURIComponent(p.slug)}`),
        lastModified: p.updatedAt.toISOString(),
      })),
    ];
  },
  ["public-sitemap-v1"],
  { revalidate: 300, tags: ["catalog"] },
);
export default function sitemap() {
  return links();
}
