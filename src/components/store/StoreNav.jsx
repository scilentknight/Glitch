import Link from "next/link";
import { ChevronRight } from "lucide-react";

/** Breadcrumb. `trail` lists categories root first; `category` is the single-level shorthand. */
export function Crumb({ current, category, trail }) {
  const steps = trail || (category ? [category] : []);
  return (
    <nav className="store-frame store-crumb" aria-label="Breadcrumb">
      <Link href="/">Home</Link>
      <ChevronRight size={12} />
      {steps.map((c) => (
        <span key={c.slug} style={{ display: "contents" }}>
          <Link href={`/shop?category=${encodeURIComponent(c.slug)}`}>{c.name}</Link>
          <ChevronRight size={12} />
        </span>
      ))}
      <span aria-current="page">{current}</span>
    </nav>
  );
}
