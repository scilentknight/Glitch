/** @param {number} paisa Integer amount in the smallest currency unit. @returns {string} */
export function rupees(paisa) {
  const amount = Number(paisa) / 100;
  return `Rs. ${new Intl.NumberFormat("en-NP", { minimumFractionDigits: Number.isInteger(amount) ? 0 : 2, maximumFractionDigits: 2 }).format(amount)}`;
}

/** @param {object} drop @param {number} now Epoch milliseconds. @returns {"Upcoming"|"Live"|"Past"} */
export function dropStatus(drop, now) {
  if (new Date(drop.startsAt).getTime() > now) return "Upcoming";
  if (drop.endsAt && new Date(drop.endsAt).getTime() <= now) return "Past";
  return "Live";
}

/** Local links only: reject control characters, protocol changes and network-path URLs. */
export function storeLink(value, fallback = "/#catalog") {
  return typeof value === "string" && /^\/(?![\\/])[^\\\s]*$|^#[\w-]+$/u.test(value)
    ? value
    : fallback;
}

export function openPanel(name, detail) {
  window.dispatchEvent(new CustomEvent(`glitch:${name}`, { detail }));
}

/** Some early inventory rows point to the former illustration filenames. */
export function editorialImage(url) {
  if (!url || !storeLink(url, "") || !url.startsWith("/")) return "";
  return url.replace(/^\/editorial\/(shell|tee|cargo|hoodie|campaign)\.svg$/, "/editorial/$1.webp");
}

/** Build a shareable catalog URL, clearing obsolete page numbers after filtering. */
export function catalogLink(current = {}, changes = {}, path = "/shop") {
  const query = new URLSearchParams();
  const values = { ...current, page: undefined, ...changes };
  for (const [k, v] of Object.entries(values)) {
    if (
      v !== undefined &&
      v !== null &&
      v !== "" &&
      !(k === "sort" && v === "newest") &&
      !(k === "page" && Number(v) === 1)
    )
      query.set(k, String(v));
  }
  return `${path}${query.size ? `?${query}` : ""}${path === "/" ? "#catalog" : ""}`;
}

/** Separate calendar URL state from catalog filters when both live on the home page.
 * @param {object} params Public page search params. @returns {{page:number,status?:string}} */
export function calendarParams(params = {}) {
  const status = String(params.dropStatus || "").toUpperCase(),
    page = Number(params.dropPage || 1);
  return {
    page: Number.isInteger(page) && page >= 1 && page <= 10000 ? page : 1,
    ...(["UPCOMING", "LIVE", "PAST"].includes(status) ? { status } : {}),
  };
}
