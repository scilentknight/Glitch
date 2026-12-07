"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  AlignJustify,
  ArrowRight,
  ArrowUpRight,
  Fingerprint,
  MapPin,
  Search,
  ShoppingBag,
  UserRound,
} from "lucide-react";
import { GlitchLogo } from "@/components/ui/Brand";
import { Sheet } from "@/components/ui/Primitives";
import SearchPanel from "./SearchPanel";
import { openPanel } from "./format";
import { useBag } from "@/components/commerce/bag";

const links = [
  ["Shop", "/shop"],
  ["Collections", "/collections"],
  ["Drops", "/drops"],
];

export function StoreHeader() {
  const [menu, setMenu] = useState(false);
  const [search, setSearch] = useState(false);
  const pathname = usePathname();
  const { items, user } = useBag();
  const bagCount = items.reduce((sum, row) => sum + row.quantity, 0);
  const hidden = pathname.startsWith("/admin") || pathname.startsWith("/api-docs");
  useEffect(() => {
    if (hidden) return;
    function onKey(event) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearch((old) => !old);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [hidden]);
  if (hidden) return null;
  return (
    <header className="store-header">
      <a className="g-skip" href="#main-content">
        Skip to content
      </a>
      <div className="topline">
        <div className="store-frame">
          <span>
            <i className="signal-dot" /> SYSTEM ONLINE
          </span>
          <p>
            Independent streetwear <b>/</b> Kathmandu, Nepal
          </p>
          <span className="top-geo">27°42′ N &nbsp;85°19′ E</span>
        </div>
      </div>
      <div className="store-frame navrow">
        <Link className="store-brand" href="/" aria-label="GLITCH home">
          <GlitchLogo micro />
          <strong>GLITCH</strong>
        </Link>
        <nav className="main-nav" aria-label="Main navigation">
          {links.map(([name, url]) => (
            <Link
              key={name}
              href={url}
              aria-current={pathname === url ? "page" : undefined}
              data-current={
                pathname === url || (url === "/shop" && pathname.startsWith("/products/"))
              }
            >
              {name}
              {name === "Drops" && <i className="signal-dot" />}
            </Link>
          ))}
        </nav>
        <div className="nav-actions">
          <button
            type="button"
            className="icon-btn"
            aria-label="Search catalog"
            onClick={() => setSearch(true)}
          >
            <Search />
          </button>
          {user ? (
            <Link className="icon-btn nav-login" href="/account" aria-label="My account">
              <UserRound />
            </Link>
          ) : (
            <button
              type="button"
              className="icon-btn nav-login"
              aria-label="Sign in"
              onClick={() => openPanel("auth")}
            >
              <UserRound />
            </button>
          )}
          <button
            type="button"
            className="icon-btn nav-bag"
            aria-label={`Open shopping bag, ${bagCount} items`}
            onClick={() => openPanel("cart")}
          >
            <ShoppingBag />
            <span>Bag</span>
            <b>{bagCount}</b>
          </button>
          <button
            type="button"
            className="icon-btn mobile-menu"
            aria-label="Open navigation"
            onClick={() => setMenu(true)}
          >
            <AlignJustify />
          </button>
        </div>
      </div>
      <Sheet open={menu} title="Directory" onClose={() => setMenu(false)}>
        <nav className="menu-list" aria-label="Mobile navigation">
          {[...links, ["My account", "/account"], ["Checkout", "/checkout"]].map(([label, url]) => (
            <Link key={url} href={url} onClick={() => setMenu(false)}>
              {label}
              <ArrowUpRight />
            </Link>
          ))}
          {!user && (
            <button
              onClick={() => {
                setMenu(false);
                openPanel("auth");
              }}
            >
              Sign in / Register <ArrowRight />
            </button>
          )}
        </nav>
      </Sheet>
      {search && <SearchPanel onClose={() => setSearch(false)} />}
    </header>
  );
}

export function StoreFooter() {
  const path = usePathname();
  if (path.startsWith("/admin") || path.startsWith("/api-docs")) return null;
  return (
    <footer className="store-footer">
      <div className="store-frame">
        <div className="footer-main">
          <div className="footer-brand">
            <GlitchLogo />
            <p>
              You are the anomaly.
              <br />
              Move different.
            </p>
          </div>
          <nav aria-label="Footer store links">
            <span className="micro-label">Directory</span>
            {links.map(([name, href]) => (
              <Link key={name} href={href}>
                {name}
              </Link>
            ))}
          </nav>
          <nav aria-label="Customer links">
            <span className="micro-label">Access</span>
            <Link href="/account">My account</Link>
            <button onClick={() => openPanel("cart")}>Shopping bag</button>
            <Link href="/admin">Admin access</Link>
          </nav>
          <div className="footer-location">
            <Fingerprint size={32} />
            <span className="micro-label">Independent label</span>
            <p>
              <MapPin size={14} /> Kathmandu, Nepal
            </p>
          </div>
        </div>
        <div className="footer-fine">
          <span>© {new Date().getFullYear()} GLITCH</span>
          <span>
            DEFY THE CODE <b>{"//"}</b> EST. KTM
          </span>
        </div>
      </div>
    </footer>
  );
}

/** Rebuild the animation context after navigation; never hide content before JS is ready. */
export function MotionLayer() {
  const path = usePathname();
  const mounted = useRef(false);
  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (media.matches || path.startsWith("/admin") || path.startsWith("/api-docs")) return;
    let active = true;
    let ctx;
    const cancel = () => ctx?.revert();
    Promise.all([import("gsap"), import("gsap/ScrollTrigger")])
      .then(([{ gsap }, { ScrollTrigger }]) => {
        if (!active || media.matches) return;
        gsap.registerPlugin(ScrollTrigger);
        ctx = gsap.context(() => {
          if (mounted.current)
            gsap.from("main", { opacity: 0.6, duration: 0.2, clearProps: "opacity" });
          gsap.utils
            .toArray("[data-reveal]")
            .forEach((node) =>
              gsap.from(node, {
                y: 12,
                duration: 0.42,
                ease: "power2.out",
                scrollTrigger: { trigger: node, start: "top 98%", once: true },
              }),
            );
          if (!window.matchMedia("(hover: hover)").matches) return;
          const nudge = (event) => {
            const control = event.target.closest?.(".hero-actions .g-button,.section-more,.collection-arrow");
            if (!control || control.contains(event.relatedTarget) || media.matches) return;
            const arrow = control.querySelector("svg");
            if (arrow) gsap.fromTo(arrow, {x:-3,y:3}, {x:0,y:0,duration:0.22,clearProps:"transform",overwrite:"auto"});
          };
          document.addEventListener("pointerover",nudge);
          return () => document.removeEventListener("pointerover",nudge);
        });
        mounted.current = true;
      })
      .catch(() => {});
    media.addEventListener("change", cancel);
    return () => {
      active = false;
      cancel();
      media.removeEventListener("change", cancel);
    };
  }, [path]);
  return null;
}
