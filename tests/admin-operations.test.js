import { beforeEach, describe, expect, it, vi } from "vitest";
const { prisma, guard, guardedService } = vi.hoisted(() => ({
  prisma: {},
  guard: vi.fn(),
  guardedService: vi.fn(),
}));
vi.mock("@/lib/prisma", () => ({ prisma }));
vi.mock("@/lib/auth", () => ({ requireUser: guard }));
vi.mock("@/lib/env", () => ({ env: { MAIL_FROM_ADDRESS: "ops@example.org" } }));
vi.mock("@/lib/orders-payments", () => ({ transaction: (fn) => prisma.$transaction(fn) }));
vi.mock("next/cache", () => ({ revalidateTag: vi.fn() }));
import { changeOrder, auditStock, saveAdmin } from "../src/lib/admin/mutations.js";
import { dashboard, listAdmin } from "../src/lib/admin/queries.js";
import { adminRoute } from "../src/lib/admin/http.js";
import { HttpError } from "../src/lib/api.js";

function orderTx(status, payments) {
  return {
    $queryRaw: vi.fn(),
    order: {
      findUniqueOrThrow: vi
        .fn()
        .mockResolvedValue({ id: 9, status, number: "GL-TEST", email: "a@example.org", payments }),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    payment: { updateMany: vi.fn() },
    stockMovement: {
      groupBy: vi.fn().mockResolvedValue([
        { variantId: 12, _sum: { delta: -2 } },
        { variantId: 13, _sum: { delta: 0 } },
      ]),
      create: vi.fn(),
    },
    variant: { update: vi.fn() },
    mailJob: { upsert: vi.fn() },
    orderEvent: { create: vi.fn().mockResolvedValue({ id: 200 }) },
  };
}
describe("fulfillment and stock", () => {
  it("locks the order, restores only outstanding COD debits, voids due payment and queues one email", async () => {
    const tx = orderTx("PACKED", [{ provider: "COD", status: "DUE" }]);
    await changeOrder(tx, 9, {
      expectedStatus: "PACKED",
      status: "CANCELLED",
      note: "Dispatch withdrawn",
    });
    expect(tx.$queryRaw).toHaveBeenCalledOnce();
    expect(tx.stockMovement.create).toHaveBeenCalledOnce();
    expect(tx.variant.update).toHaveBeenCalledWith({
      where: { id: 12 },
      data: { stock: { increment: 2 } },
    });
    expect(tx.payment.updateMany).toHaveBeenCalledWith({
      where: { orderId: 9, provider: "COD", status: "DUE" },
      data: { status: "VOID" },
    });
    expect(tx.mailJob.upsert.mock.calls[0][0].create.text).toContain("Dispatch withdrawn");
  });
  it("records delivery and cash collection without adjusting sold stock again", async () => {
    const tx = orderTx("SHIPPED", [{ provider: "COD", status: "DUE" }]);
    await changeOrder(tx, 9, { expectedStatus: "SHIPPED", status: "DELIVERED" });
    expect(tx.payment.updateMany.mock.calls[0][0].data.status).toBe("PAID");
    expect(tx.stockMovement.create).not.toHaveBeenCalled();
  });
  it.each([
    ["CONFIRMED", "CONFIRMED", "CANCELLED", "KHALTI", "PAID"],
    ["PENDING_PAYMENT", "PENDING_PAYMENT", "CONFIRMED", "ESEWA", "PENDING"],
    ["PACKED", "CONFIRMED", "PACKED", "COD", "DUE"],
    ["PACKED", "PACKED", "SHIPPED", "KHALTI", "REFUNDING"],
  ])(
    "rejects stale/unsafe %s → %s / %s (%s %s)",
    async (current, expectedStatus, status, provider, payment) => {
      const tx = orderTx(current, [{ provider, status: payment }]);
      await expect(changeOrder(tx, 9, { expectedStatus, status })).rejects.toMatchObject({
        status: 409,
      });
      expect(tx.order.updateMany).not.toHaveBeenCalled();
      expect(tx.mailJob.upsert).not.toHaveBeenCalled();
    },
  );
  it("alerts only when crossing a threshold, and logs only real stock changes", async () => {
    const tx = {
      stockMovement: { create: vi.fn() },
      user: { findMany: vi.fn().mockResolvedValue([{ id: 88, email: "ops@example.org" }]) },
      mailJob: { upsert: vi.fn() },
    };
    const v = { stock: 3, lowStockThreshold: 3, id: 1, sku: "AX", updatedAt: new Date() };
    await auditStock(tx, v, { stock: 7, lowStockThreshold: 3 }, "Count");
    await auditStock(tx, v, v, "Count");
    expect(tx.mailJob.upsert).toHaveBeenCalledOnce();
    expect(tx.stockMovement.create.mock.calls).toEqual([
      [{ data: { variantId: 1, delta: -4, reason: "Count" } }],
    ]);
  });
  it("does not commit an inventory adjustment on stale revision", async () => {
    const tx = {
      variant: {
        findUniqueOrThrow: vi.fn().mockResolvedValue({ stock: 8 }),
        updateMany: vi.fn().mockResolvedValue({ count: 0 }),
      },
      stockMovement: { create: vi.fn() },
    };
    prisma.$transaction = (fn) => fn(tx);
    await expect(
      saveAdmin("inventory", 3, {
        stock: 7,
        lowStockThreshold: 2,
        reason: "Count",
        updatedAt: "2026-03-04T00:00:00Z",
      }),
    ).rejects.toMatchObject({ status: 409 });
    expect(tx.stockMovement.create).not.toHaveBeenCalled();
  });
});
describe("analytics and operator-only table access", () => {
  beforeEach(() => vi.clearAllMocks());
  it("buckets Nepal-local inclusive dates and fills days with no orders", async () => {
    Object.assign(prisma, {
      $queryRaw: vi
        .fn()
        .mockResolvedValue([{ day: "2026-03-04", orders: 2n, revenue: 2000n, sales: 1n }]),
      variant: { fields: { lowStockThreshold: "field" }, count: vi.fn().mockResolvedValue(3) },
      orderItem: { aggregate: vi.fn().mockResolvedValue({ _sum: { quantity: 2 } }) },
    });
    const r = await dashboard({ from: "2026-03-04", to: "2026-03-05" });
    expect(prisma.$queryRaw.mock.calls[0].slice(1).map((d) => d.toISOString())).toEqual([
      "2026-03-03T18:15:00.000Z",
      "2026-03-05T18:15:00.000Z",
    ]);
    expect(r.rows[1]).toEqual({ day: "2026-03-05", orders: 0, sales: 0, revenue: 0 });
    expect(r).toMatchObject({ revenue: 2000, units: 2, lowStock: 3, orders: 2, sales: 1 });
    await expect(dashboard({ from: "2024-01-01", to: "2026-01-01" })).rejects.toMatchObject({
      status: 422,
    });
  });
  it("keeps regional filters on both the count and page; stable sorting and pagination happen in the DB", async () => {
    Object.assign(prisma, {
      order: { count: vi.fn(() => 42), findMany: vi.fn(() => []) },
      $transaction: (xs) => Promise.all(xs),
    });
    const r = await listAdmin("orders", {
      status: "PACKED",
      provinceId: "3",
      districtId: "11",
      q: "GL",
      sort: "total",
      dir: "asc",
      page: 2,
      pageSize: 10,
    });
    const args = prisma.order.findMany.mock.calls[0][0];
    expect(args.where).toMatchObject({ status: "PACKED", provinceId: 3, districtId: 11 });
    expect(args.where).toEqual(prisma.order.count.mock.calls[0][0].where);
    expect(args).toMatchObject({ skip: 10, take: 10, orderBy: [{ total: "asc" }, { id: "asc" }] });
    expect(r.total).toBe(42);
    expect(args.select).not.toHaveProperty("guestTokenHash");
    await expect(listAdmin("orders", { sort: "emailPassword" })).rejects.toMatchObject({
      status: 422,
    });
  });
  it("denies non-admins before invoking services and makes successful responses private", async () => {
    const req = new Request("http://localhost/api/v1/admin/orders");
    guard.mockRejectedValueOnce(new HttpError(403, "Forbidden"));
    const handler = adminRoute(guardedService);
    expect((await handler(req)).status).toBe(403);
    expect(guardedService).not.toHaveBeenCalled();
    expect(guard).toHaveBeenCalledWith(req, "ADMIN");
    guard.mockResolvedValueOnce({ role: "ADMIN" });
    guardedService.mockResolvedValueOnce({ rows: [] });
    const ok = await handler(req);
    expect(ok.status).toBe(200);
    expect(ok.headers.get("cache-control")).toBe("private, no-store");
  });
});
