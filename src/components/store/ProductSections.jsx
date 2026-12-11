"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { Modal } from "@/components/ui/Primitives";
import { ProductTile } from "./Catalog";
import { VariantSelector, WishlistScope } from "./ProductControls";

/** Admin-curated homepage sections. The server only sends sections that hold products,
 * so an empty section renders nothing at all: no heading, container or spacing. */
export default function ProductSections({ sections }) {
  const [quick, setQuick] = useState(null);
  if (!sections?.length) return null;
  return (
    <WishlistScope>
      {sections.map((section, n) =>
        section.products.length > 0 ? (
          <section
            key={section.key}
            className="store-section store-frame product-rail"
            id={section.key}
            aria-labelledby={`${section.key}-title`}
            data-reveal
          >
            <div className="section-line">
              <div>
                <div className="eyebrow">
                  <span /> {section.value.toUpperCase()} &nbsp;/&nbsp; {String(n + 1).padStart(2, "0")}
                </div>
                <h2 id={`${section.key}-title`}>
                  {section.title}
                  <i aria-hidden="true">.</i>
                </h2>
              </div>
              <Link className="section-more" href="/shop">
                Full catalog <ArrowUpRight size={16} />
              </Link>
            </div>
            <div className="product-grid">
              {section.products.map((p, i) => (
                <ProductTile key={p.id} product={p} index={i + 1} onAdd={setQuick} />
              ))}
            </div>
          </section>
        ) : null,
      )}
      {quick && (
        <Modal title={quick.name} open onClose={() => setQuick(null)}>
          <VariantSelector product={quick} onAdded={() => setQuick(null)} />
          <Link className="text-button" href={`/products/${quick.slug}`} onClick={() => setQuick(null)}>
            Product details <ArrowUpRight size={16} />
          </Link>
        </Modal>
      )}
    </WishlistScope>
  );
}
