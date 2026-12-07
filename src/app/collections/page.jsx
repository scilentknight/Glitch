import { getCategories } from "@/lib/catalog";
import Collections from "@/components/store/Collections";
import { Crumb } from "@/components/store/StoreNav";

export const dynamic = "force-dynamic";
export const metadata = { title: "Field collections", alternates: { canonical: "/collections" } };
export default async function CollectionsPage() {
  return (
    <main className="storefront index-page">
      <Crumb current="Collections" />
      <Collections categories={await getCategories()} standalone />
    </main>
  );
}
