"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  Archive,
  Boxes,
  ChevronDown,
  ClipboardList,
  FileSpreadsheet,
  FolderTree,
  Gauge,
  Home,
  Image as ImageIcon,
  Layers,
  Map,
  MapPin,
  RadioTower,
  Tags,
  UsersRound,
} from "lucide-react";
import { directory } from "@/lib/admin/directory";
import { GlitchLogo } from "@/components/ui/Brand";

const icons = {
  products: Archive,
  categories: FolderTree,
  attributes: Tags,
  drops: RadioTower,
  inventory: Boxes,
  movements: Activity,
  uploads: FileSpreadsheet,
  orders: ClipboardList,
  customers: UsersRound,
  addresses: MapPin,
  delivery: Map,
  sections: Layers,
  banners: ImageIcon,
};
export default function Navigation({ operator }) {
  const path = usePathname(),
    router = useRouter(),
    section = path.split("/")[2] || "",
    keys = Object.keys(directory);
  return (
    <aside className="ops-nav">
      <div className="ops-id">
        <span className="ops-idmark">
          <GlitchLogo micro aria-hidden width={29} />
        </span>
        <div>
          <b>GLITCH / OPS</b>
          <small>CONTROL ROOM</small>
        </div>
      </div>
      <nav className="ops-desktop" aria-label="Admin directory">
        <Link href="/admin" aria-current={section === "" ? "page" : undefined}>
          <Gauge />
          Overview
        </Link>
        {["Merchandising", "Fulfillment", "Publishing"].map((group) => (
          <div key={group}>
            <p className="ops-label">{group}</p>
            {keys
              .filter((k) => directory[k].group === group)
              .map((k) => {
                const Icon = icons[k];
                return (
                  <Link
                    key={k}
                    href={`/admin/${k}`}
                    aria-current={section === k ? "page" : undefined}
                  >
                    <Icon />
                    {directory[k].name}
                  </Link>
                );
              })}
          </div>
        ))}
        <Link href="/">
          <Home />
          View storefront
        </Link>
      </nav>
      <div className="ops-mobile">
        <label>
          <span className="ops-label">Workspace</span>
          <select
            aria-label="Admin workspace"
            value={section}
            onChange={(e) => router.push(e.target.value ? `/admin/${e.target.value}` : "/admin")}
          >
            <option value="">Overview</option>
            {keys.map((k) => (
              <option key={k} value={k}>
                {directory[k].name}
              </option>
            ))}
          </select>
        </label>
        <ChevronDown aria-hidden size={14} />
      </div>
      <div className="ops-operator">
        <i />
        {operator}
        <small>ADMIN</small>
      </div>
    </aside>
  );
}
