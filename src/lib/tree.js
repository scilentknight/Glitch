/** Category tree helpers shared by the admin, the API and the storefront. Pure and isomorphic. */

/**
 * Order rows depth-first (siblings keep their incoming order) and annotate each with
 * `depth`, `path` (ancestor names, root first) and `childCount`. Rows whose parent is
 * missing are treated as roots; a corrupt cycle is broken instead of looping.
 * @template {{id:number,parentId?:number|null,name:string}} T
 * @param {T[]} rows
 * @returns {Array<T & {depth:number,path:string[],childCount:number}>}
 */
export function flattenTree(rows) {
  const ids = new Set(rows.map((r) => r.id));
  const kids = new Map();
  for (const r of rows) {
    const parent =
      r.parentId != null && ids.has(r.parentId) && r.parentId !== r.id ? r.parentId : null;
    if (!kids.has(parent)) kids.set(parent, []);
    kids.get(parent).push(r);
  }
  const out = [],
    seen = new Set();
  const walk = (parent, depth, path) => {
    for (const r of kids.get(parent) || []) {
      if (seen.has(r.id)) continue;
      seen.add(r.id);
      out.push({ ...r, depth, path, childCount: (kids.get(r.id) || []).length });
      walk(r.id, depth + 1, [...path, r.name]);
    }
  };
  walk(null, 0, []);
  // Anything left belongs to a cycle; surface it at the root rather than hide it.
  for (const r of rows)
    if (!seen.has(r.id)) {
      seen.add(r.id);
      out.push({ ...r, depth: 0, path: [], childCount: (kids.get(r.id) || []).length });
      walk(r.id, 1, [r.name]);
    }
  return out;
}

/**
 * The category itself and every descendant.
 * @param {{id:number,parentId?:number|null}[]} rows @param {number} id @returns {Set<number>}
 */
export function descendantIds(rows, id) {
  const kids = new Map();
  for (const r of rows) {
    if (r.parentId == null) continue;
    if (!kids.has(r.parentId)) kids.set(r.parentId, []);
    kids.get(r.parentId).push(r.id);
  }
  const out = new Set([id]),
    queue = [id];
  while (queue.length)
    for (const child of kids.get(queue.shift()) || [])
      if (!out.has(child)) {
        out.add(child);
        queue.push(child);
      }
  return out;
}

/**
 * Ancestors of a category, root first (excluding the category itself).
 * @template {{id:number,parentId?:number|null}} T @param {T[]} rows @param {number} id @returns {T[]}
 */
export function ancestors(rows, id) {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const out = [],
    seen = new Set([id]);
  for (let p = byId.get(byId.get(id)?.parentId); p && !seen.has(p.id); p = byId.get(p.parentId)) {
    seen.add(p.id);
    out.unshift(p);
  }
  return out;
}

/**
 * Categories shoppers can reach: visible, with every ancestor visible too.
 * @template {{id:number,parentId?:number|null,visible:boolean}} T @param {T[]} rows @returns {T[]}
 */
export function reachable(rows) {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const memo = new Map();
  const ok = (r, guard = new Set()) => {
    if (memo.has(r.id)) return memo.get(r.id);
    if (guard.has(r.id)) return false;
    guard.add(r.id);
    const parent = r.parentId != null ? byId.get(r.parentId) : null;
    const value = r.visible && (!parent || ok(parent, guard));
    memo.set(r.id, value);
    return value;
  };
  return rows.filter((r) => ok(r));
}
