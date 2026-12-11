import Link from "next/link";
import { getCategories } from "@/lib/catalog";
import { ancestors } from "@/lib/tree";
import CatalogSection from "@/components/store/CatalogSection";
import { Crumb } from "@/components/store/StoreNav";
import { GlitchImage } from "@/components/ui/Brand";

export async function generateMetadata({ searchParams }) {
  const q = await searchParams;
  const onlyCategory = q.category && Object.keys(q).length === 1;
  const category = onlyCategory ? (await getCategories()).find((c) => c.slug === q.category) : null;
  return {
    title: category ? `${category.name} collection` : "Shop the catalog",
    ...(category?.description ? { description: category.description.slice(0, 200) } : {}),
    alternates: {
      canonical: category ? `/shop?category=${encodeURIComponent(category.slug)}` : "/shop",
    },
    robots: { index: !Object.keys(q).length || Boolean(category), follow: true },
  };
}
export default async function ShopPage({ searchParams }) {
  const [categories, query] = await Promise.all([getCategories(), searchParams]);
  const category =
    typeof query.category === "string" ? categories.find((c) => c.slug === query.category) : null;
  const children = category ? categories.filter((c) => c.parentId === category.id) : [];
  const cover = category?.banner || category?.image;
  return (
    <main className="storefront index-page">
      <Crumb
        trail={category ? ancestors(categories, category.id) : []}
        current={category ? category.name : "Shop"}
      />
      {category && (
        <section className="store-frame category-hero" aria-label={`${category.name} collection`}>
          {cover && <GlitchImage src={cover} alt="" sizes="100vw" priority />}
          <div>
            <div className="eyebrow">
              <span /> {category.path.length ? category.path.join(" / ") : "COLLECTION"}
            </div>
            <h1>
              {category.name}
              <i aria-hidden="true">.</i>
            </h1>
            {category.description && <p>{category.description}</p>}
            {children.length > 0 && (
              <nav className="chip-row" aria-label={`${category.name} subcategories`}>
                {children.map((c) => (
                  <Link key={c.id} href={`/shop?category=${encodeURIComponent(c.slug)}`}>
                    {c.name} ({c.count})
                  </Link>
                ))}
              </nav>
            )}
          </div>
        </section>
      )}
      <CatalogSection
        path="/shop"
        title={category ? `${category.name} index` : "Shop the index"}
        categories={categories}
        query={query}
      />
    </main>
  );
}
