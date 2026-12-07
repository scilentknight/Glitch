import { getDropPage } from "@/lib/catalog";
import { Drops } from "@/components/store/Campaign";
import { Crumb } from "@/components/store/StoreNav";
import { calendarParams } from "@/components/store/format";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Drop radar",
  description:
    "The GLITCH release calendar. Browse live drops, track upcoming releases and get notified when they launch.",
  alternates: { canonical: "/drops" },
};
export default async function DropsPage({ searchParams }) {
  const query = await searchParams,
    calendar = await getDropPage(calendarParams(query));
  return (
    <main className="storefront index-page">
      <Crumb current="Drops" />
      <Drops
        key={`${query.dropStatus || ""}-${query.dropPage || ""}`}
        calendar={calendar}
        initialTime={Date.now()}
        initialStatus={query.dropStatus}
        standalone
      />
    </main>
  );
}
