import { describe, expect, it } from "vitest";
import {
  combinations,
  mergeVariants,
  optionKey,
  optionTitle,
  variantLabel,
} from "../src/lib/variants.js";
import { ancestors, descendantIds, flattenTree, reachable } from "../src/lib/tree.js";

describe("variant options", () => {
  it("keys combinations by value ID in attribute order", () => {
    expect(
      optionKey([
        { attributeId: 2, valueId: 9 },
        { attributeId: 1, valueId: 4 },
      ]),
    ).toBe("4-9");
  });
  it("generates every combination across any number of attributes", () => {
    const out = combinations([
      { attributeId: 1, valueIds: [1, 2, 3] },
      { attributeId: 2, valueIds: [7, 8] },
      { attributeId: 3, valueIds: [5] },
    ]);
    expect(out).toHaveLength(6);
    expect(new Set(out.map(optionKey)).size).toBe(6);
    expect(
      combinations([
        { attributeId: 1, valueIds: [1] },
        { attributeId: 2, valueIds: [] },
      ]),
    ).toEqual([]);
  });
  it("keeps existing variant data when regenerating", () => {
    const kept = { key: "v-1", sku: "KEEP", options: [{ attributeId: 1, valueId: 1 }] };
    const next = mergeVariants(
      combinations([{ attributeId: 1, valueIds: [1, 2] }]),
      [kept, { key: "v-2", options: [{ attributeId: 1, valueId: 3 }] }],
      () => ({ key: "new", sku: "NEW" }),
    );
    expect(next.map((v) => v.sku)).toEqual(["KEEP", "NEW"]);
    expect(next[0]).toBe(kept);
  });
  it("carries variants over when an attribute is added", () => {
    const old = { key: "v-1", sku: "BLK-L", options: [{ attributeId: 1, valueId: 1 }] };
    const next = mergeVariants(
      combinations([
        { attributeId: 1, valueIds: [1] },
        { attributeId: 3, valueIds: [7, 8] },
      ]),
      [old],
      () => ({ key: "new", sku: "NEW" }),
    );
    expect(next.map((v) => v.sku)).toEqual(["BLK-L", "NEW"]);
    expect(next[0].key).toBe("v-1");
    expect(next[0].options).toHaveLength(2);
  });
  it("labels combinations by attribute position from arrays or maps", () => {
    const attrs = [
      { id: 1, position: 1, values: [{ id: 4, value: "L" }] },
      { id: 2, position: 0, values: [{ id: 9, value: "Black" }] },
    ];
    const opts = [
      { attributeId: 1, valueId: 4 },
      { attributeId: 2, valueId: 9 },
    ];
    expect(optionTitle(opts, attrs)).toBe("Black / L");
    const map = new Map(
      attrs.map((a) => [a.id, { ...a, values: new Map(a.values.map((v) => [v.id, v])) }]),
    );
    expect(optionTitle(opts, map)).toBe("Black / L");
  });
  it("falls back from title to order snapshot to legacy labels", () => {
    expect(variantLabel({ title: "Black / L", color: "x" })).toBe("Black / L");
    expect(variantLabel({ options: "Red / S" })).toBe("Red / S");
    expect(variantLabel({ color: "Moss", size: "M" })).toBe("Moss / M");
  });
});

describe("category tree", () => {
  const rows = [
    { id: 1, name: "Clothing", parentId: null, visible: true },
    { id: 3, name: "T-Shirts", parentId: 2, visible: true },
    { id: 2, name: "Men", parentId: 1, visible: false },
    { id: 4, name: "Oversized", parentId: 3, visible: true },
    { id: 5, name: "Electronics", parentId: null, visible: true },
  ];
  it("orders depth-first with depth, path and child counts", () => {
    const flat = flattenTree(rows);
    expect(flat.map((r) => r.name)).toEqual([
      "Clothing",
      "Men",
      "T-Shirts",
      "Oversized",
      "Electronics",
    ]);
    expect(flat.find((r) => r.id === 4)).toMatchObject({
      depth: 3,
      path: ["Clothing", "Men", "T-Shirts"],
    });
    expect(flat.find((r) => r.id === 1).childCount).toBe(1);
  });
  it("finds descendants and ancestors at any depth", () => {
    expect([...descendantIds(rows, 2)].sort()).toEqual([2, 3, 4]);
    expect(ancestors(rows, 4).map((r) => r.id)).toEqual([1, 2, 3]);
  });
  it("hides a whole branch under a hidden category", () => {
    expect(reachable(rows).map((r) => r.id)).toEqual([1, 5]);
  });
  it("survives a corrupt cycle", () => {
    const loop = [
      { id: 1, name: "A", parentId: 2 },
      { id: 2, name: "B", parentId: 1 },
    ];
    expect(flattenTree(loop)).toHaveLength(2);
    expect(ancestors(loop, 1).length).toBeLessThanOrEqual(1);
  });
});
