import { catalogQuery, getFacets, listProducts, pageSize } from "@/lib/catalog";
import Catalog from "./Catalog";

/** SSR the initial result page; client-side navigation then uses the same service via the public API. */
export default async function CatalogSection({ query, categories, title, path = "/", arrivals }) {
  const parsed = catalogQuery.safeParse(query);
  const isDefault = parsed.success && Object.keys(parsed.data).every(key=>key==="sort"||key==="page") && parsed.data.page===1 && parsed.data.sort==="newest";
  const [initial, facets] = await Promise.all([
    isDefault&&arrivals ? {...arrivals,page:1,pageSize} : parsed.success ? listProducts(parsed.data) : { products: [], page: 1, pageSize, total: 0 },
    getFacets(),
  ]);
  return (
    <Catalog
      key={JSON.stringify(query)}
      initialQuery={parsed.success ? parsed.data : {}}
      initial={initial}
      invalid={!parsed.success}
      facets={facets}
      categories={categories}
      path={path}
      title={title}
    />
  );
}
