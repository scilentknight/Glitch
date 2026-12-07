import Link from "next/link";
import { ChevronRight } from "lucide-react";

export function Crumb({ current, category }) {
  return (
    <nav className="store-frame store-crumb" aria-label="Breadcrumb">
      <Link href="/">Home</Link>
      <ChevronRight size={12} />
      {category && (
        <>
          <Link href={`/shop?category=${encodeURIComponent(category.slug)}`}>{category.name}</Link>
          <ChevronRight size={12} />
        </>
      )}
      <span aria-current="page">{current}</span>
    </nav>
  );
}
