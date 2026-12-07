import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowUpRight, Layers3, Truck } from "lucide-react";
import { getProduct } from "@/lib/catalog";
import { env } from "@/lib/env";
import { Crumb } from "@/components/store/StoreNav";
import { VariantSelector, WishlistScope, WishButton } from "@/components/store/ProductControls";
import ProductGallery from "@/components/store/ProductGallery";

export async function generateMetadata({ params }) {
  const { slug } = await params,
    p = await getProduct(slug);
  if (!p) return { title: "Product unavailable", robots: { index: false } };
  const title = p.seoTitle || p.name,
    description = p.seoDescription || p.description.slice(0, 200),
    url = `/products/${encodeURIComponent(p.slug)}`;
  const images = p.images.length
    ? p.images
    : [{ url: "/editorial/campaign.webp", alt: "GLITCH campaign" }];
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { type: "website", siteName: "GLITCH", title, description, url, images },
    twitter: { card: "summary_large_image", title, description, images: images.map((i) => i.url) },
  };
}

export default async function ProductPage({ params, searchParams }) {
  const [{ slug }, query] = await Promise.all([params, searchParams]),
    p = await getProduct(slug);
  if (!p) notFound();
  const url = new URL(`/products/${encodeURIComponent(p.slug)}`, env.NEXT_PUBLIC_APP_URL).href;
  const structured = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: p.name,
    description: p.description,
    category: p.category.name,
    image: p.images.map((i) => new URL(i.url, env.NEXT_PUBLIC_APP_URL).href),
    brand: { "@type": "Brand", name: "GLITCH" },
    url,
    offers: p.variants.map((v) => ({
      "@type": "Offer",
      url,
      sku: v.sku,
      priceCurrency: "NPR",
      price: (v.price / 100).toFixed(2),
      availability: `https://schema.org/${v.stock > 0 ? "InStock" : "OutOfStock"}`,
      itemCondition: "https://schema.org/NewCondition",
    })),
  };
  return (
    <main className="storefront detail-page">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structured).replace(/</g, "\\u003c") }}
      />
      <Crumb category={p.category} current={p.name} />
      <div className="store-frame detail-grid">
        <ProductGallery name={p.name} images={p.images} />
        <section className="detail-copy">
          <div className="eyebrow">
            <span /> GLT FIELD EQUIPMENT
          </div>
          <Link
            className="detail-type"
            href={`/shop?category=${encodeURIComponent(p.category.slug)}`}
          >
            {p.category.name} <ArrowUpRight size={13} />
          </Link>
          <h1>
            {p.name}
            <i aria-hidden="true">.</i>
          </h1>
          <p className="description">{p.description}</p>
          <WishlistScope>
            <VariantSelector
              product={p}
              sticky
              preferredColor={query.color}
              preferredSize={query.size}
            />
            <WishButton product={p} withLabel />
          </WishlistScope>
          <div className="detail-notes">
            <span>
              <Truck size={18} /> Delivery within Nepal
            </span>
            <span>
              <Layers3 size={18} /> GLITCH field collection
            </span>
          </div>
        </section>
      </div>
      <div className="store-frame detail-return">
        <Link className="text-button" href="/shop">
          <ArrowLeft size={16} /> Back to the index
        </Link>
      </div>
    </main>
  );
}
