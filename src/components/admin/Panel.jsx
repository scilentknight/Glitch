import Link from "next/link";
import { ArrowLeft, ArrowUpRight, CircleAlert } from "lucide-react";
export function Heading({ eyebrow, title, description, children }) {
  return (
    <header className="ops-heading">
      <div>
        <p className="ops-eyebrow">
          <span /> {eyebrow}
        </p>
        <h1>
          {title}
          <i>.</i>
        </h1>
        <p>{description}</p>
      </div>
      {children}
    </header>
  );
}
export function Action({ href, children, primary = false }) {
  return (
    <Link className={`ops-btn${primary ? " ops-primary" : ""}`} href={href}>
      {children}
      <ArrowUpRight size={15} />
    </Link>
  );
}
export function Back({ href, children }) {
  return (
    <Link className="ops-back" href={href}>
      <ArrowLeft size={14} />
      {children}
    </Link>
  );
}
export function Notice({ children }) {
  return (
    <div className="ops-notice" role="alert">
      <CircleAlert size={18} />
      <div>{children}</div>
    </div>
  );
}
export function Badge({ value }) {
  return (
    <span
      className="ops-badge"
      data-tone={
        ["ACTIVE", "LIVE", "PAID", "DELIVERED", "VISIBLE", "VERIFIED", "IN STOCK"].includes(value)
          ? "ok"
          : ["LOW STOCK", "CANCELLED", "REFUNDED", "REJECTED", "REVIEW"].includes(value)
            ? "warn"
            : "neutral"
      }
    >
      {String(value ?? "—").replaceAll("_", " ")}
    </span>
  );
}
