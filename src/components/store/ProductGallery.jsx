"use client";

import { useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Layers3, Maximize2, Minus, Plus } from "lucide-react";
import { GlitchImage } from "@/components/ui/Brand";
import { Modal } from "@/components/ui/Primitives";
import { useSelectedVariant } from "./ProductControls";

/** Show the selected variant's own main image and gallery when it has any, otherwise the
 * product-level gallery. Remounting per image set returns the carousel to its first slide. */
export default function ProductGallery({ images, name }) {
  const variant = useSelectedVariant();
  const own = variant
    ? [
        ...(variant.image
          ? [{ url: variant.image, alt: `${name} – ${variant.title || variant.sku}` }]
          : []),
        ...(variant.images || []),
      ].filter((im, i, list) => im.url && list.findIndex((x) => x.url === im.url) === i)
    : [];
  const shown = own.length ? own : images;
  const label = own.length ? `${name} – ${variant.title || variant.sku}` : name;
  return <Gallery key={shown.map((i) => i.url).join("|")} images={shown} name={label} />;
}

/** Swipe a gallery image, use the arrows/filmstrip, or open a scrollable 2x inspection view. */
function Gallery({ images, name }) {
  const [index, setIndex] = useState(0),
    [open, setOpen] = useState(false),
    [zoom, setZoom] = useState(false);
  const start = useRef(null),
    swiped = useRef(false);
  const image = images[index];
  if (!image)
    return (
      <div className="gallery-empty">
        <Layers3 size={42} />
        <span>Product image unavailable</span>
      </div>
    );
  function move(n) {
    setIndex((i) => (i + n + images.length) % images.length);
    setZoom(false);
  }
  function begin(e) {
    start.current = [e.touches[0].clientX, e.touches[0].clientY];
    swiped.current = false;
  }
  function end(e) {
    if (!start.current || zoom) return;
    const dx = e.changedTouches[0].clientX - start.current[0],
      dy = e.changedTouches[0].clientY - start.current[1];
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.5 && images.length > 1) {
      swiped.current = true;
      move(dx < 0 ? 1 : -1);
    }
    start.current = null;
  }
  function arrows(e) {
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      move(e.key === "ArrowLeft" ? -1 : 1);
    }
  }
  const nav = images.length > 1 && (
    <div className="gallery-arrows">
      <button type="button" aria-label="Previous image" onClick={() => move(-1)}>
        <ChevronLeft size={18} />
      </button>
      <button type="button" aria-label="Next image" onClick={() => move(1)}>
        <ChevronRight size={18} />
      </button>
    </div>
  );
  const count = (
    <span className="gallery-count" aria-live="polite">
      {String(index + 1).padStart(2, "0")} <b>/</b> {String(images.length).padStart(2, "0")}
    </span>
  );
  return (
    <div className="product-gallery" onKeyDown={arrows}>
      <div className="gallery-stage" onTouchStart={begin} onTouchEnd={end}>
        <button
          className="gallery-open"
          aria-label={`Zoom image: ${image.alt || name}`}
          onClick={() => {
            if (!swiped.current) {
              setZoom(false);
              setOpen(true);
            }
            swiped.current = false;
          }}
        >
          <GlitchImage
            src={image.url}
            alt={image.alt || name}
            sizes="(max-width: 760px) 100vw, 55vw"
          />
          <span className="zoom-icon">
            <Maximize2 size={19} />
          </span>
        </button>
        {count}
        {nav}
      </div>
      {images.length > 1 && (
        <div className="gallery-thumbs" aria-label="Gallery thumbnails">
          {images.map((img, i) => (
            <button
              type="button"
              key={`${img.url}-${i}`}
              aria-pressed={i === index}
              aria-label={`View image ${i + 1}: ${img.alt || name}`}
              onClick={() => setIndex(i)}
            >
              <GlitchImage src={img.url} alt="" sizes="64px" />
            </button>
          ))}
        </div>
      )}
      {open && (
        <Modal
          title={`${name} / Image ${index + 1}`}
          open
          onClose={() => {
            setOpen(false);
            setZoom(false);
          }}
          className="image-modal"
        >
          <div className="zoom-viewport" onTouchStart={begin} onTouchEnd={end}>
            <div className="zoom-canvas" data-zoom={zoom}>
              <GlitchImage
                src={image.url}
                alt={image.alt || name}
                sizes={zoom ? "200vw" : "85vw"}
              />
            </div>
          </div>
          <div className="zoom-controls">
            {nav}
            <button type="button" className="g-button outline" onClick={() => setZoom(!zoom)}>
              {zoom ? <Minus size={16} /> : <Plus size={16} />} {zoom ? "Fit image" : "Zoom 2×"}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
