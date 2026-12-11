import Link from "next/link";
import { ArrowRight, ArrowUpRight, Layers3 } from "lucide-react";
import { GlitchImage } from "@/components/ui/Brand";
import { catalogLink } from "./format";

/** Cover images and counts come from published products in each CMS collection. */
export default function Collections({
  categories,
  title = "Field collections",
  standalone = false,
  hasCatalog = true,
}) {
  const Heading = standalone ? "h1" : "h2";
  // The grid shows top-level collections; their subcategories open from the shop page.
  const tops = categories.filter((c) => !c.depth);
  return (
    <section className="store-frame store-section collections-section" id="collections" data-reveal>
      <div className="section-line">
        <div>
          <div className="eyebrow">
            <span /> THE FIELD GUIDE &nbsp;/&nbsp; 01
          </div>
          <Heading>
            {title}
            <i>.</i>
          </Heading>
        </div>
        <Link className="section-more" href="/shop">
          Shop all <ArrowUpRight size={17} />
        </Link>
      </div>
      {tops.length ? (
        <div className="collection-grid">
          {tops.map((c, i) => (
            <Link
              className="collection-card"
              key={c.id}
              href={catalogLink(
                {},
                { category: c.slug },
                standalone || !hasCatalog ? "/shop" : "/",
              )}
            >
              {c.image ? (
                <GlitchImage
                  src={c.image}
                  alt={c.alt || c.name}
                  sizes="(max-width: 599px) 50vw, (max-width: 900px) 50vw, 25vw"
                />
              ) : (
                <span className="no-image">
                  <Layers3 size={36} />
                </span>
              )}
              <div className="collection-wash" />
              <span className="collection-code">
                FIELD UNIT <b>/</b> {String(i + 1).padStart(2, "0")}
              </span>
              <div className="collection-caption">
                <div>
                  <small>
                    {String(c.count).padStart(2, "0")} {c.count === 1 ? "piece" : "pieces"}
                  </small>
                  <h3>{c.name}</h3>
                  {c.childCount > 0 && (
                    <small className="collection-sub">
                      {c.childCount} {c.childCount === 1 ? "subcategory" : "subcategories"}
                    </small>
                  )}
                </div>
                <span className="collection-arrow">
                  <ArrowUpRight size={18} />
                </span>
              </div>
            </Link>
          ))}
        </div>
      ) : (
        <div className="empty-band">
          <Layers3 />
          <div>
            <h3>No collections published yet.</h3>
            <Link className="text-button" href="/shop">
              Browse the catalog <ArrowRight size={16} />
            </Link>
          </div>
        </div>
      )}
    </section>
  );
}
