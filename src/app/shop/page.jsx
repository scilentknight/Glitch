import { getCategories } from "@/lib/catalog";
import CatalogSection from "@/components/store/CatalogSection";
import { Crumb } from "@/components/store/StoreNav";

export async function generateMetadata({ searchParams }) {
  const q = await searchParams;
  const onlyCategory = q.category && Object.keys(q).length === 1;
  const category = onlyCategory ? (await getCategories()).find((c) => c.slug === q.category) : null;
  return {
    title: category ? `${category.name} collection` : "Shop the catalog",
    alternates: {
      canonical: category ? `/shop?category=${encodeURIComponent(category.slug)}` : "/shop",
    },
    robots: { index: !Object.keys(q).length || Boolean(category), follow: true },
  };
}
export default async function ShopPage({ searchParams }) {
  const [categories, query] = await Promise.all([getCategories(), searchParams]);
  return (
    <main className="storefront index-page">
      <Crumb current="Shop" />
      <CatalogSection path="/shop" title="Shop the index" categories={categories} query={query} />
    </main>
  );
}
