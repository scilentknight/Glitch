import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/prisma";
import { env } from "@/lib/env";
import { getCategories } from "@/lib/catalog";

export const dynamic = "force-dynamic";
const links = unstable_cache(
  async () => {
    // Hidden categories hide their whole branch, so derive reachability from the tree.
    const categories = await getCategories();
    const products = await prisma.product.findMany({
      where: { status: "ACTIVE", deletedAt: null, categoryId: { in: categories.map((c) => c.id) } },
      select: { slug: true, updatedAt: true },
      orderBy: { id: "asc" },
    });
    const updated = new Map(
      (
        await prisma.category.findMany({
          where: { id: { in: categories.map((c) => c.id) } },
          select: { id: true, updatedAt: true },
        })
      ).map((c) => [c.id, c.updatedAt]),
    );
    const absolute = (path) => new URL(path, env.NEXT_PUBLIC_APP_URL).href;
    return [
      ...["/", "/shop", "/collections", "/drops"].map((path) => ({
        url: absolute(path),
        priority: path === "/" ? 1 : 0.85,
        changeFrequency: "daily",
      })),
      ...categories.map((c) => ({
        url: absolute(`/shop?category=${encodeURIComponent(c.slug)}`),
        lastModified: updated.get(c.id)?.toISOString(),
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
