import { beforeEach, describe, expect, it, vi } from "vitest";
const { prisma, tx, revalidate } = vi.hoisted(() => {
  const tx = {
    attribute: { findFirst: vi.fn() },
    attributeValue: { findMany: vi.fn() },
    product: { findMany: vi.fn() },
    productSection: { createMany: vi.fn(), deleteMany: vi.fn() },
  };
  return { tx, prisma: { $transaction: vi.fn((fn) => fn(tx)) }, revalidate: vi.fn() };
});
vi.mock("../src/lib/prisma.js", () => ({ prisma }));
vi.mock("next/cache", () => ({ revalidateTag: revalidate }));
import { changeSections } from "../src/lib/admin/sections.js";
import { isSectionAttribute, sectionTitle } from "../src/lib/sections.js";

beforeEach(() => {
  vi.clearAllMocks();
  tx.attribute.findFirst.mockResolvedValue({ id: 5 });
  tx.attributeValue.findMany.mockImplementation(({ where }) =>
    where.id.in.filter((id) => [51, 52, 53].includes(id)).map((id) => ({ id })),
  );
  tx.product.findMany.mockImplementation(({ where }) =>
    where.id.in.filter((id) => id <= 10).map((id) => ({ id })),
  );
  tx.productSection.createMany.mockImplementation(({ data }) => ({ count: data.length - 1 }));
  tx.productSection.deleteMany.mockResolvedValue({ count: 2 });
});

describe("section titles", () => {
  it("adds a noun only when the value does not already name a group", () => {
    expect(sectionTitle("Trending")).toBe("Trending Products");
    expect(sectionTitle("Featured")).toBe("Featured Products");
    expect(sectionTitle("Flash Sale")).toBe("Flash Sale");
    expect(sectionTitle("Sale")).toBe("Sale");
    expect(sectionTitle("New Arrivals")).toBe("New Arrivals");
  });
  it("matches the section attribute case-insensitively", () => {
    expect(isSectionAttribute(" product section ")).toBe(true);
    expect(isSectionAttribute("Size")).toBe(false);
  });
});

describe("bulk section assignment", () => {
  it("adds every product to every section, skipping existing pairs and keeping others", async () => {
    const result = await changeSections({ productIds: [1, 2, 3, 2], valueIds: [51, 52] }, "add");
    const { data, skipDuplicates } = tx.productSection.createMany.mock.calls[0][0];
    expect(skipDuplicates).toBe(true);
    expect(data).toHaveLength(6);
    expect(data).toContainEqual({ productId: 3, valueId: 52 });
    expect(tx.productSection.deleteMany).not.toHaveBeenCalled();
    expect(result).toEqual({ products: 3, sections: 2, changed: 5, unchanged: 1 });
    expect(revalidate).toHaveBeenCalledWith("catalog");
  });
  it("removes only the chosen pairs", async () => {
    await changeSections({ productIds: [1], valueIds: [53] }, "remove");
    expect(tx.productSection.deleteMany).toHaveBeenCalledWith({
      where: { productId: { in: [1] }, valueId: { in: [53] } },
    });
  });
  it("rejects values outside the Product Section attribute and unknown products", async () => {
    await expect(changeSections({ productIds: [1], valueIds: [99] }, "add")).rejects.toMatchObject({
      status: 422,
    });
    await expect(changeSections({ productIds: [77], valueIds: [51] }, "add")).rejects.toMatchObject({
      status: 422,
    });
    expect(tx.productSection.createMany).not.toHaveBeenCalled();
  });
  it("explains when the Product Section attribute has not been created", async () => {
    tx.attribute.findFirst.mockResolvedValue(null);
    await expect(changeSections({ productIds: [1], valueIds: [51] }, "add")).rejects.toMatchObject({
      status: 409,
    });
  });
  it("requires at least one product and one section", async () => {
    await expect(changeSections({ productIds: [], valueIds: [51] }, "add")).rejects.toThrow();
    await expect(changeSections({ productIds: [1], valueIds: [] }, "add")).rejects.toThrow();
  });
});
