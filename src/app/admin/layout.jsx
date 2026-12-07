import Navigation from "@/components/admin/Navigation";
import { adminPageUser } from "@/lib/admin/access";
import "./operations.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Operations", robots: { index: false, follow: false } };
export default async function AdminLayout({ children }) {
  const user = await adminPageUser();
  return (
    <div className="ops">
      <div className="ops-shell">
        <Navigation operator={`${user.firstName} ${user.lastName}`} />
        <main className="ops-main">{children}</main>
      </div>
    </div>
  );
}
