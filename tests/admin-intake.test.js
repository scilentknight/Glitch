import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
const { prisma, stock, revalidate } = vi.hoisted(() => ({
  prisma: {
    category: { findMany: vi.fn() },
    product: { findMany: vi.fn() },
    variant: { findMany: vi.fn() },
    $transaction: vi.fn(),
  },
  stock: vi.fn(),
  revalidate: vi.fn(),
}));
vi.mock("@/lib/prisma", () => ({ prisma }));
vi.mock("@/lib/admin/mutations", () => ({ auditStock: stock }));
vi.mock("next/cache", () => ({ revalidateTag: revalidate }));
import { intake } from "../src/lib/admin/excel.js";
import { makeTemplate } from "../src/lib/admin/workbook.js";
let bytes;
beforeAll(async () => {
  bytes = await makeTemplate(["outerwear"]);
});
beforeEach(() => {
  vi.resetAllMocks();
  prisma.category.findMany.mockResolvedValue([{ id: 2, slug: "outerwear" }]);
  prisma.product.findMany.mockResolvedValue([]);
  prisma.variant.findMany.mockResolvedValue([{ sku: "FIELD-CBN-M" }]);
});
describe("import plan and commit", () => {
  it("previews without writes, then imports only approved rows and logs errors in the same transaction", async () => {
    const preview = await intake(bytes, "delivery.xlsx", false);
    expect(preview).toMatchObject({ valid: 1, rejected: 1, imported: 0, logId: null });
    expect(prisma.$transaction).not.toHaveBeenCalled();
    const tx = {
      product: { upsert: vi.fn().mockImplementation(({ create }) => ({ ...create, id: 9 })) },
      variant: { create: vi.fn().mockImplementation(({ data }) => ({ ...data, id: 8 })) },
      uploadLog: { create: vi.fn().mockResolvedValue({ id: 42 }) },
    };
    prisma.$transaction.mockImplementation((fn) => fn(tx));
    const result = await intake(bytes, "delivery.xlsx", true, preview.revision);
    expect(result).toMatchObject({ imported: 1, rejected: 1, logId: 42 });
    expect(stock).toHaveBeenCalledOnce();
    expect(tx.variant.create.mock.calls[0][0].data).toMatchObject({
      productId: 9,
      sku: "FIELD-CBN-L",
      price: 480000,
    });
    expect(tx.uploadLog.create.mock.calls[0][0].data.details).toEqual([
      { row: 2, sku: "FIELD-CBN-M", errors: ["SKU already exists."] },
    ]);
    expect(revalidate).toHaveBeenCalledWith("catalog");
  });
  it("rejects a stale preview before writing any rows", async () => {
    const preview = await intake(bytes, "delivery.xlsx", false);
    prisma.variant.findMany.mockResolvedValue([]);
    await expect(intake(bytes, "delivery.xlsx", true, preview.revision)).rejects.toMatchObject({
      status: 409,
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
  it("aborts the transaction when another import wins a SKU race; no success report is written", async () => {
    const tx = {
      product: { upsert: vi.fn().mockImplementation(({ create }) => ({ ...create, id: 9 })) },
      variant: { create: vi.fn().mockRejectedValue({ code: "P2002" }) },
      uploadLog: { create: vi.fn() },
    };
    prisma.$transaction.mockImplementation((fn) => fn(tx));
    await expect(intake(bytes, "delivery.xlsx", true)).rejects.toMatchObject({ status: 409 });
    expect(tx.uploadLog.create).not.toHaveBeenCalled();
    expect(stock).not.toHaveBeenCalled();
    expect(revalidate).not.toHaveBeenCalled();
  });
});
