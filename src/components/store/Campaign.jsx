"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Bell,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Asterisk,
  Radio,
} from "lucide-react";
import { GlitchImage, GlitchText } from "@/components/ui/Brand";
import { Button, Input, Modal } from "@/components/ui/Primitives";
import { validateEmail } from "@/lib/validation/formValidation";
import { calendarParams, dropStatus, storeLink } from "./format";

function useClock(initial, enabled) {
  const [now, setNow] = useState(initial);
  useEffect(() => {
    if(!enabled)return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [enabled]);
  return now;
}

function Countdown({ startsAt, now }) {
  const seconds = Math.max(0, Math.ceil((new Date(startsAt).getTime() - now) / 1000));
  const units = [
    Math.floor(seconds / 86400),
    Math.floor(seconds / 3600) % 24,
    Math.floor(seconds / 60) % 60,
    seconds % 60,
  ];
  return (
    <div className="countdown" role="timer" aria-label="Time until launch">
      {units.map((n, i) => (
        <span key={i}>
          <strong>{String(n).padStart(2, "0")}</strong>
          <small>{["days", "hrs", "min", "sec"][i]}</small>
        </span>
      ))}
    </div>
  );
}

function Notify({ drop, onClose, now }) {
  const [email, setEmail] = useState("");
  const [error, setError] = useState(null);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    const errors = validateEmail(email);
    if (errors.length) {
      setError({summary:errors,email:errors});
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/v1/drops/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dropId: drop.id, email: email.trim().toLowerCase() }),
      });
      if (!res.ok) {
        const result = await res.json().catch(() => ({}));
        setError({summary:result.summary?.length?result.summary:[result.message||"Subscription failed. Try again."],email:result.errors?.email||[]});
        return;
      }
      setSent(true);
    } catch (e) {
      setError({summary:[e.message || "Unable to subscribe right now."],email:[]});
    } finally {
      setBusy(false);
    }
  }
  const launched=dropStatus(drop,now)!=="Upcoming";
  return (
    <Modal title={launched?"The drop has launched.":sent ? "You’re on the list." : "Get the drop signal"} open onClose={onClose}>
      {launched?<><p>{drop.name} is now in the release archive.</p><Link className="g-button accent" href={`/shop?drop=${drop.id}`} onClick={onClose}>Explore the drop <ArrowUpRight size={17}/></Link></>:sent ? (
        <>
          <p role="status">We’ll email you when {drop.name} goes live.</p>
          <Button onClick={onClose}>
            Back to GLITCH <ArrowRight size={16} />
          </Button>
        </>
      ) : (
        <form onSubmit={submit} noValidate className="notify-form">
          {error && (
            <div role="alert" className="validation-summary">
              <ul>{error.summary.map((message,i)=><li key={i}>{message}</li>)}</ul>
            </div>
          )}
          <p>
            One email when <strong>{drop.name}</strong> goes live.
          </p>
          <Input
            label="Email address"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={error?.email.join(" ")}
          />
          <Button type="submit" disabled={busy}>
            {busy ? "Joining…" : "Notify me"} <Bell size={16} />
          </Button>
        </form>
      )}
    </Modal>
  );
}

const baseBanner = {
  title: "DEFY THE CODE",
  subtitle: "You are the anomaly. Move different. The system wasn't built for you.",
  image: "/editorial/campaign.webp",
  href: "/#catalog",
};

function HeroTitle({ title }) {
  const words = title.trim().split(/\s+/);
  const breakAt = words.length <= 3 ? Math.max(1, words.length - 1) : Math.ceil(words.length / 2);
  const lineOne = words.slice(0, breakAt).join(" ");
  const lineTwo = words.slice(breakAt).join(" ");
  return (
    <h1 aria-label={title} className={title.length > 26 ? "long-title" : ""}>
      <GlitchText>{lineOne}</GlitchText>
      {lineTwo && (
        <>
          <br />
          <em>
            <GlitchText>{lineTwo}</GlitchText>
          </em>
        </>
      )}
    </h1>
  );
}

export function Hero({
  banners = [],
  drops = [],
  initialTime,
  hasCatalog = true,
  hasDrops = true,
}) {
  const now = useClock(initialTime,drops.length>0);
  const [index, setIndex] = useState(0);
  const [notify, setNotify] = useState(false);
  const sorted = drops
    .filter((d) => d.enabled !== false && dropStatus(d, now) !== "Past")
    .sort((a, b) => +new Date(a.startsAt) - +new Date(b.startsAt));
  const splash =
    sorted.find((d) => dropStatus(d, initialTime) === "Upcoming") ||
    sorted.filter((d) => dropStatus(d, now) === "Live").at(-1) ||
    sorted[0];
  const available = banners.filter((b) => b.visible !== false);
  const slides = [
    ...(splash
      ? [
          {
            ...splash,
            title: splash.name,
            image: splash.banner,
            subtitle: splash.description,
            drop: true,
          },
        ]
      : []),
    ...(available.length ? available : [baseBanner]),
  ];
  const active = index % slides.length;
  const slide = slides[active];
  const upcoming = slide.drop && dropStatus(slide, now) === "Upcoming";
  const label = slide.drop
    ? upcoming
      ? "Upcoming drop"
      : "Drop is live"
    : "Independent streetwear";
  const destination = slide.drop ? `/shop?drop=${slide.id}` : storeLink(slide.href);
  function cycle(step) {
    setIndex((n) => (n + step + slides.length) % slides.length);
  }
  return (
    <>
      <section className="editorial-hero" aria-label="Featured campaign">
        <GlitchImage
          src={slide.image || baseBanner.image}
          sizes="100vw"
          priority
          alt={
            slide.image && slide.image !== baseBanner.image
              ? `${slide.title} campaign`
              : "GLITCH shell jacket in the streets of Kathmandu"
          }
          className="campaign-photo"
        />
        <div className="hero-shade" />
        <div className="store-frame hero-inner">
          <div className="hero-copy">
            <div className="hero-kicker">
              <span className="bracket-label">
                <i className="signal-dot" /> {label}
              </span>
              <span className="hero-rule" />
              <span>VOL. {String(active + 1).padStart(2, "0")}</span>
            </div>
            <HeroTitle title={slide.title || baseBanner.title} />
            <p>{slide.subtitle || baseBanner.subtitle}</p>
            {upcoming && <Countdown startsAt={slide.startsAt} now={now} />}
            <div className="hero-actions">
              {upcoming ? (
                <Button onClick={() => setNotify(true)}>
                  Notify me <Bell size={17} />
                </Button>
              ) : (
                <Link
                  className="g-button accent"
                  href={!hasCatalog && destination === "/#catalog" ? "/shop" : destination}
                >
                  {slide.drop ? "Shop the drop" : "Shop the collection"}
                  <ArrowUpRight size={20} />
                </Link>
              )}
              <Link className="hero-link" href={hasDrops ? "#drops" : "/drops"}>
                Explore drops <ArrowDownRight size={16} />
              </Link>
            </div>
          </div>
          <div className="campaign-tag">
            <Crosshair size={16} />
            <span>
              GLT &nbsp;/&nbsp; FIELD STUDY
              <br />
              KATHMANDU, NP
            </span>
          </div>
          <div className="hero-index">
            <span className="index-line" />
            <small>
              {String(active + 1).padStart(2, "0")} <b>/</b>{" "}
              {String(slides.length).padStart(2, "0")}
            </small>
            {slides.length > 1 && (
              <>
                <button className="icon-btn" onClick={() => cycle(-1)} aria-label="Previous banner">
                  <ChevronLeft size={18} />
                </button>
                <button className="icon-btn" onClick={() => cycle(1)} aria-label="Next banner">
                  <ChevronRight size={18} />
                </button>
              </>
            )}
          </div>
        </div>
      </section>
      <div className="signal-strip" aria-label="GLITCH field notes">
        <div>
          {[
            "Independent streetwear",
            "Kathmandu, Nepal",
            "Defy the code",
            "Limited-run drops",
            "Move different",
          ].map((item) => (
            <span key={item}>
              <Asterisk size={18} strokeWidth={2.8} />
              {item}
            </span>
          ))}
        </div>
      </div>
      {notify && slide.drop && <Notify drop={slide} now={now} onClose={() => setNotify(false)} />}
    </>
  );
}

const statuses = ["All", "Live", "Upcoming", "Past"];
const resolveStatus = (value) =>
  statuses.find((s) => s.toLowerCase() === String(value || "").toLowerCase()) || "All";

export function Drops({ calendar, title, initialTime, standalone = false, initialStatus }) {
  const [selected, setSelected] = useState(null);
  const [status, setStatus] = useState(resolveStatus(initialStatus));
  const [data, setData] = useState(calendar),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const now=useClock(initialTime,Boolean(data.nextChange)||Boolean(selected));
  const active = useRef(null);
  const load = useCallback(async () => {
    const query = calendarParams(Object.fromEntries(new URLSearchParams(location.search)));
    setStatus(resolveStatus(query.status));
    active.current?.abort();
    const abort = new AbortController();
    active.current = abort;
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/v1/drops?${new URLSearchParams(query)}`, {
        signal: abort.signal,
        cache: "no-store",
      });
      if (!res.ok) throw Error();
      const next = await res.json();
      if (!abort.signal.aborted) setData(next);
    } catch {
      if (!abort.signal.aborted) setError("The release calendar could not load.");
    } finally {
      if (!abort.signal.aborted) setBusy(false);
    }
  }, []);
  useEffect(() => {
    window.addEventListener("popstate", load);
    return () => {
      active.current?.abort();
      window.removeEventListener("popstate", load);
    };
  }, [load]);
  useEffect(() => {
    if (!data.nextChange) return;
    const ms = Math.max(50, Math.min(2147483000, Date.parse(data.nextChange) - Date.now() + 100));
    const timer = setTimeout(load, ms);
    return () => clearTimeout(timer);
  }, [data, load]);
  function chooseStatus(value, page = 1) {
    const url = new URL(location.href);
    if (value === "All") url.searchParams.delete("dropStatus");
    else url.searchParams.set("dropStatus", value.toLowerCase());
    if (page <= 1) url.searchParams.delete("dropPage");
    else url.searchParams.set("dropPage", String(page));
    if (!standalone) url.hash = "drops";
    if (url.href !== location.href) window.history.pushState(null, "", url);
    load();
  }
  const enabled = data.drops.filter((d) => d.enabled !== false);
  const visible = enabled.filter((d) => status === "All" || dropStatus(d, now) === status);
  const Heading = standalone ? "h1" : "h2";
  return (
    <section className="store-section drops-section store-frame" id="drops" data-reveal>
      <div className="section-line">
        <div>
          <div className="eyebrow">
            <span /> TRANSMISSION 03
          </div>
          <Heading>
            {title || "Drop radar"}
            <i>.</i>
          </Heading>
        </div>
        <Radio className="section-symbol" size={32} />
      </div>
      <div className="chip-row" aria-label="Filter drop status">
        {statuses.map((s) => (
          <button key={s} onClick={() => chooseStatus(s)} aria-pressed={status === s}>
            {s}
          </button>
        ))}
      </div>
      {visible.length ? (
        visible.map((d) => (
          <article className="drop-line" key={d.id}>
            <div className="drop-date">
              <b>
                {new Date(d.startsAt).toLocaleDateString("en-GB", {
                  day: "2-digit",
                  timeZone: "Asia/Kathmandu",
                })}
              </b>
              <span>
                {new Date(d.startsAt).toLocaleDateString("en-GB", {
                  month: "short",
                  timeZone: "Asia/Kathmandu",
                })}
              </span>
            </div>
            <div className="drop-copy">
              <span className="badge">
                <i className="signal-dot" /> {dropStatus(d, now)}
              </span>
              <h3>{d.name}</h3>
              {d.description && <p>{d.description}</p>}
              {dropStatus(d, now) === "Upcoming" && <Countdown startsAt={d.startsAt} now={now} />}
              {dropStatus(d, now) === "Live" && d.products?.length > 0 && (
                <div className="drop-products">
                  {d.products
                    .map((item) => item.product || item)
                    .filter((p) => p.slug)
                    .map((p) => (
                      <Link key={p.slug} href={`/products/${p.slug}`}>
                        {p.name} <ArrowUpRight size={13} />
                      </Link>
                    ))}
                </div>
              )}
            </div>
            {dropStatus(d, now) === "Upcoming" ? (
              <Button tone="outline" onClick={() => setSelected(d)}>
                Notify me <Bell size={16} />
              </Button>
            ) : (
              dropStatus(d, now) === "Live" && (
                <Link className="g-button outline" href={`/shop?drop=${d.id}`}>
                  Shop drop <ArrowUpRight size={17} />
                </Link>
              )
            )}
          </article>
        ))
      ) : (
        <div className="empty-band">
          <Radio size={29} />
          <div>
            <h3>Frequency clear.</h3>
            <p>
              {status === "All"
                ? "No scheduled releases. Check back for the next transmission."
                : `No ${status.toLowerCase()} drops right now.`}
            </p>
          </div>
        </div>
      )}
      {busy && (
        <p role="status" className="result-meta">
          Loading calendar…
        </p>
      )}
      {error && (
        <div role="alert" className="validation-summary">
          {error}{" "}
          <button type="button" className="text-button" onClick={load}>
            Try again
          </button>
        </div>
      )}
      {(data.total > data.pageSize || data.page > 1) && (
        <nav className="pagination" aria-label="Drop calendar pages">
          {data.page > 1 && (
            <button
              className="icon-btn"
              aria-label="Previous drop page"
              disabled={busy}
              onClick={() =>
                chooseStatus(
                  status,
                  Math.min(data.page - 1, Math.max(1, Math.ceil(data.total / data.pageSize))),
                )
              }
            >
              <ChevronLeft size={17} />
            </button>
          )}
          <span>
            Page {data.page} / {Math.max(1, Math.ceil(data.total / data.pageSize))}
          </span>
          {data.page * data.pageSize < data.total && (
            <button
              className="icon-btn"
              aria-label="Next drop page"
              disabled={busy}
              onClick={() => chooseStatus(status, data.page + 1)}
            >
              <ChevronRight size={17} />
            </button>
          )}
        </nav>
      )}
      {selected && <Notify drop={selected} now={now} onClose={() => setSelected(null)} />}
    </section>
  );
}
