import { randomUUID } from "node:crypto";
import { test, expect } from "@playwright/test";

test("merchant SKU → guest COD → one inventory debit → invoice and cancellation", async ({ playwright, request }) => {
  const origin = process.env.NEXT_PUBLIC_APP_URL;
  const options = { baseURL: origin, extraHTTPHeaders: { Origin: origin } };
  const merchant = await playwright.request.newContext(options);
  const stranger = await playwright.request.newContext(options);
  const seed = await merchant.post("/api/v1/auth/login", { data: { identifier: "scilentknight512@gmail.com", password: process.env.SEED_ADMIN_PASSWORD } });
  expect(seed.status()).toBe(200);
  const sku = `TEST-${randomUUID()}`;
  const released = await (await request.get("/api/v1/products")).json();
  const create = await merchant.post("/api/v1/admin/products", { data: {
    name: "Test Run Shell", slug: sku.toLowerCase(), categoryId: released.products[0].categoryId,
    description: "Isolated checkout test fixture", status: "ACTIVE", images: [],
    variants: [{ sku, color: "Carbon", size: "M", price: 250000, stock: 7, lowStockThreshold: 0 }],
  } });
  expect(create.status()).toBe(201);
  const { id } = await create.json();
  try {
    const product = await (await merchant.get(`/api/v1/admin/products/${id}`)).json();
    const variant = (product.product || product.record || product).variants[0];
    const body = {
      checkoutKey: randomUUID(), provider: "COD", shippingMethod: "STANDARD",
      contact: { fullName: "Test Customer", email: `${sku}@example.test`, countryCode: "+977", number: "9812345678" },
      address: { provinceId: 3, districtId: 27, municipalityId: 307, ward: 2, street: "Market Road" },
      items: [{ variantId: variant.id, quantity: 1 }],
    };
    const mismatch = await request.post("/api/v1/orders", { data: { ...body, address: { ...body.address, districtId: 1 } } });
    expect(mismatch.status()).toBe(422);
    expect((await mismatch.json()).errors.municipalityId).toBeDefined();
    const placed = await request.post("/api/v1/orders", { data: body });
    expect(placed.status()).toBe(201);
    const receipt = await placed.json();
    expect(receipt.status).toBe("CONFIRMED");
    const repeat = await request.post("/api/v1/orders", { data: body });
    expect((await repeat.json()).number).toBe(receipt.number);
    const detailPath = `/api/v1/orders/${receipt.number}`;
    expect((await stranger.get(detailPath)).status()).toBe(404);
    const { order } = await (await request.get(detailPath)).json();
    expect(order.total).toBe(265000);
    expect(order.addressSnapshot.municipality).toBe("Kathmandu Metropolitan City");
    const adminOrders = await (await merchant.get(`/api/v1/admin/orders?q=${receipt.number}&districtId=27`)).json();
    expect(adminOrders.rows).toHaveLength(1);
    const record = adminOrders.rows[0];
    const invoice = await merchant.get(`/api/v1/admin/orders/${record.id}/invoice`);
    expect((await invoice.body()).subarray(0, 4).toString()).toBe("%PDF");
    const stock = async () => (await (await merchant.get(`/api/v1/admin/inventory?q=${sku}`)).json()).rows[0].stock;
    expect(await stock()).toBe(6);
    const cancel = await merchant.put(`/api/v1/admin/orders/${record.id}`, {
      data: { status: "CANCELLED", expectedStatus: "CONFIRMED", note: "Local acceptance test completed." },
    });
    expect(cancel.ok()).toBe(true);
    expect(await stock()).toBe(7);
  } finally {
    await merchant.delete(`/api/v1/admin/products/${id}`);
    await Promise.all([merchant.dispose(), stranger.dispose()]);
  }
});
