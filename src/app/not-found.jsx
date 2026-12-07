import Link from "next/link";
import { ArrowRight, ScanLine } from "lucide-react";

export default function NotFound() {
  return (
    <main className="store-state">
      <ScanLine size={38} />
      <span className="eyebrow">ERROR / 404</span>
      <h1>Off the grid.</h1>
      <p>This page or product is no longer available.</p>
      <Link className="g-button accent" href="/shop">
        Browse the catalog <ArrowRight size={17} />
      </Link>
    </main>
  );
}
