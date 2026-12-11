import { getHome } from "@/lib/catalog";
import { Drops, Hero } from "@/components/store/Campaign";
import Collections from "@/components/store/Collections";
import CatalogSection from "@/components/store/CatalogSection";
import ProductSections from "@/components/store/ProductSections";
import { calendarParams } from "@/components/store/format";

export const metadata = { alternates: { canonical: "/" } };

export default async function HomePage({ searchParams }) {
  const query = await searchParams,
    home = await getHome(calendarParams(query));
  const initialTime = Date.now();
  const hasCatalog = home.sections.some((s) => s.key === "catalog");
  return (
    <main className="storefront">
      <Hero
        banners={home.banners}
        drops={home.featuredDrops}
        initialTime={initialTime}
        hasCatalog={hasCatalog}
        hasDrops={home.sections.some((s) => s.key === "drops")}
      />
      {home.productSections.length > 0 && <ProductSections sections={home.productSections} />}
      {home.sections.map((s) =>
        s.key === "collections" ? (
          <Collections
            key={s.key}
            title={s.title}
            categories={home.categories}
            hasCatalog={hasCatalog}
          />
        ) : s.key === "catalog" ? (
          <CatalogSection key={s.key} query={query} categories={home.categories} title={s.title} arrivals={{products:home.products,total:home.total}} />
        ) : s.key === "drops" ? (
          <Drops
            key={`${s.key}-${query.dropStatus || ""}-${query.dropPage || ""}`}
            calendar={home.calendar}
            title={s.title}
            initialTime={initialTime}
            initialStatus={query.dropStatus}
          />
        ) : null,
      )}
    </main>
  );
}
