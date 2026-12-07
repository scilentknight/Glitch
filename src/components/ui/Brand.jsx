import Image from "next/image";

/** Angular monogram, its horizontal tracking lines, and the optional full lockup. */
export function GlitchLogo({ micro = false, ...props }) {
  return (
    <svg
      viewBox={`0 0 96 ${micro ? 58 : 78}`}
      width={micro ? 46 : 96}
      role="img"
      aria-label="GLITCH"
      {...props}
    >
      <g fill="var(--accent, #00ff88)">
        <path d="M37 3h54l-9 12H41l-15 24h37l6-9H49l7-10h35L69 53H4L18 31h12l3-5H11l4-6h22l3-5H22z" />
        <path d="M5 34h17l-3 5H1zm10 12h16l-3 4H12zM28 7h15l-3 4H25z" />
      </g>
      {!micro && (
        <text
          x="48"
          y="73"
          textAnchor="middle"
          fill="currentColor"
          textLength="89"
          lengthAdjust="spacingAndGlyphs"
          fontFamily='var(--font-display), Eurostile, "Bank Gothic", sans-serif'
          fontWeight="900"
          fontSize="18"
          letterSpacing="2"
        >
          GLITCH
        </text>
      )}
    </svg>
  );
}

export function GlitchText({ children, className = "" }) {
  return (
    <span
      className={`glitch-text ${className}`}
      data-echo={typeof children === "string" ? children : ""}
    >
      {children}
    </span>
  );
}

const blur =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 10'%3E%3Cpath fill='%23757573' d='M0 0h10v10H0z'/%3E%3C/svg%3E";

/** Keep the clipping layer separate from the accessible image and its alt text. */
export function GlitchImage({ src, alt, sizes, priority = false, className = "", style }) {
  return (
    <span
      className={`glitch-image ${className}`}
      style={{ "--glitch-src": `url(${JSON.stringify(src)})`, ...style }}
    >
      <Image
        src={src}
        alt={alt}
        fill
        sizes={sizes}
        priority={priority}
        placeholder="blur"
        blurDataURL={blur}
      />
      <span className="image-split" aria-hidden="true" />
    </span>
  );
}
