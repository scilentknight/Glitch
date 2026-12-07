import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";

// Opt in against a migrated MySQL/MariaDB instance. The fulfillment fixture
// and its mail, payment, stock and order rows are always rolled back together.
describe.runIf(process.env.ADMIN_DB_TEST === "1")("admin database integration", () => {
  it("executes every table projection, region hierarchy and dashboard aggregate", async () => {
    const [{ listAdmin, dashboard }, { resources }] = await Promise.all([
      import("../src/lib/admin/queries.js"),
      import("../src/lib/admin/policies.js"),
    ]);
    for (const resource of resources) {
      const result = await listAdmin(resource, {
        pageSize: 2,
        ...(resource === "inventory" ? { low: "1" } : {}),
      });
      expect(result.rows.length).toBeLessThanOrEqual(2);
      expect(result.total).toBeGreaterThanOrEqual(result.rows.length);
    }
    for (const level of ["provinces", "districts", "municipalities"]) {
      expect(
        (await listAdmin("delivery", { level, q: "a", sort: "name", dir: "asc", pageSize: 3 })).rows
          .length,
      ).toBeLessThanOrEqual(3);
    }
    expect(await dashboard({ from: "2026-01-01", to: "2026-01-01" })).toMatchObject({
      rows: [{ day: "2026-01-01" }],
    });
  }, 60000);
  it("restores and voids COD exactly once under a real database transaction", async () => {
    const [{ prisma }, { changeOrder }] = await Promise.all([
      import("../src/lib/prisma.js"),
      import("../src/lib/admin/mutations.js"),
    ]);
    const marker = `ops-test-${randomUUID()}`,
      rollback = new Error("successful test rollback");
    await expect(
      prisma.$transaction(
        async (tx) => {
          const category = await tx.category.create({ data: { name: marker, slug: marker } });
          const product = await tx.product.create({
            data: {
              slug: marker,
              name: marker,
              description: "Test fixture",
              categoryId: category.id,
            },
          });
          const variant = await tx.variant.create({
            data: {
              productId: product.id,
              color: "Ink",
              size: "M",
              sku: marker,
              price: 20000,
              stock: 7,
            },
          });
          const order = await tx.order.create({
            data: {
              number: marker,
              checkoutKey: marker,
              email: "test@example.org",
              provinceId: 1,
              districtId: 1,
              addressSnapshot: {},
              shippingMethod: "STANDARD",
              subtotal: 40000,
              shipping: 0,
              total: 40000,
              status: "CONFIRMED",
              items: {
                create: {
                  variantId: variant.id,
                  name: marker,
                  sku: marker,
                  color: "Ink",
                  size: "M",
                  price: 20000,
                  quantity: 2,
                },
              },
              payments: {
                create: { provider: "COD", transactionUuid: marker, amount: 40000, status: "DUE" },
              },
              movements: { create: { variantId: variant.id, delta: -2, reason: "SALE" } },
            },
          });
          const command = { expectedStatus: "CONFIRMED", status: "CANCELLED", note: "Fixture" };
          await changeOrder(tx, order.id, command);
          await expect(changeOrder(tx, order.id, command)).rejects.toMatchObject({ status: 409 });
          const [v, saved] = await Promise.all([
            tx.variant.findUnique({ where: { id: variant.id } }),
            tx.order.findUnique({
              where: { id: order.id },
              include: { payments: true, events: true, movements: true },
            }),
          ]);
          expect(v.stock).toBe(9);
          expect(saved.status).toBe("CANCELLED");
          expect(saved.events).toHaveLength(1);
          expect(saved.payments[0].status).toBe("VOID");
          expect(saved.movements.reduce((a, m) => a + m.delta, 0)).toBe(0);
          expect(
            await tx.mailJob.count({ where: { key: `order-status:${saved.events[0].id}` } }),
          ).toBe(1);
          throw rollback;
        },
        { timeout: 30000 },
      ),
    ).rejects.toBe(rollback);
  }, 60000);
});
