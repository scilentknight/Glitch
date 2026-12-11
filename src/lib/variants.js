/** Variant option helpers shared by the admin, checkout and storefront. Pure and isomorphic. */

/**
 * Stable combination key: value IDs ordered by attribute ID, joined by "-".
 * Matches the backfill in the attributes migration.
 * @param {{attributeId:number,valueId:number}[]} options @returns {string}
 */
export function optionKey(options) {
  return [...options]
    .sort((a, b) => a.attributeId - b.attributeId)
    .map((o) => o.valueId)
    .join("-");
}

/**
 * Cartesian product of the chosen values. A selected attribute with no values yields
 * no combinations, so a half-made selection never produces partial variants.
 * @param {{attributeId:number,valueIds:number[]}[]} groups
 * @returns {{attributeId:number,valueId:number}[][]}
 */
export function combinations(groups) {
  if (!groups.length || groups.some((g) => !g.valueIds.length)) return [];
  return groups.reduce(
    (acc, g) =>
      acc.flatMap((combo) =>
        g.valueIds.map((valueId) => [...combo, { attributeId: g.attributeId, valueId }]),
      ),
    [[]],
  );
}

/** True when every option pair in `part` also appears in `whole`. */
export function contains(whole, part) {
  return part.every((p) =>
    whole.some((w) => w.attributeId === p.attributeId && w.valueId === p.valueId),
  );
}

/**
 * Keep existing rows (with their SKU, price, stock and images) for planned combinations
 * and create fresh rows for the rest, in planned order. Exact matches win; then, when an
 * attribute was added, each remaining row moves to one combination that extends its options
 * (so "Black / L" becomes "Black / L / Cotton" instead of being lost). Each row is used once.
 * @param {{attributeId:number,valueId:number}[][]} planned
 * @param {Array<{options?:object[]}>} current
 * @param {(options:object[])=>object} fresh
 */
export function mergeVariants(planned, current, fresh) {
  const used = new Set();
  const take = (pick) => {
    const i = current.findIndex((v, index) => !used.has(index) && pick(v));
    if (i < 0) return null;
    used.add(i);
    return current[i];
  };
  const exact = planned.map((options) =>
    take((v) => optionKey(v.options || []) === optionKey(options)),
  );
  return planned.map((options, i) => {
    if (exact[i]) return exact[i];
    const carried = take((v) => (v.options || []).length > 0 && contains(options, v.options));
    return carried ? { ...carried, options } : { ...fresh(options), options };
  });
}

const lookup = (collection, id) =>
  collection instanceof Map ? collection.get(id) : collection?.find?.((x) => x.id === id);

/**
 * Display label for a combination, ordered by attribute position, e.g. "Black / L".
 * `attributes` may be an array of {id,position,values:[{id,value}]} or a Map of the same
 * keyed by ID (with `values` itself an array or a Map).
 */
export function optionTitle(options, attributes) {
  return [...options]
    .map((o) => {
      const a = lookup(attributes, o.attributeId);
      return {
        o,
        position: a?.position ?? 0,
        label: String(lookup(a?.values, o.valueId)?.value ?? o.valueId),
      };
    })
    .sort((x, y) => x.position - y.position || x.o.attributeId - y.o.attributeId)
    .map((x) => x.label)
    .join(" / ")
    .slice(0, 255);
}

/**
 * Human label for a variant, cart line or order item. Prefers the stored combination
 * title, then an order snapshot, then the legacy color/size pair.
 * @param {{title?:string,options?:unknown,color?:string,size?:string}} v
 */
export function variantLabel(v) {
  if (!v) return "";
  if (v.title) return v.title;
  if (typeof v.options === "string" && v.options) return v.options;
  return [v.color, v.size].filter(Boolean).join(" / ");
}
