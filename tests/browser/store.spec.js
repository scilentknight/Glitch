import { test, expect } from "@playwright/test";

for (const width of [320, 360, 390, 768, 1024, 1440]) {
  test(`home, search, product and bag at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.getByRole("button", { name: "Search catalog" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).not.toBeVisible();
    await page.goto("/products/signal-shell");
    await expect(page.getByRole("heading", { name: "Signal Shell", exact: true })).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.getByRole("button", { name: /open shopping bag/i }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    expect(new URL(page.url()).pathname).toBe("/products/signal-shell");
    expect(errors).toEqual([]);
  });
}

test("delivery reference and API documentation are public; merchant data is not", async ({ request }) => {
  const provinces = await request.get("/api/v1/address/provinces");
  expect(provinces.ok()).toBe(true);
  expect(provinces.headers()["cache-control"]).toContain("s-maxage=86400");
  expect(await provinces.json()).toHaveLength(7);
  const districts = await (await request.get("/api/v1/address/districts?provinceId=3")).json();
  expect(districts.every(d => d.provinceId === 3)).toBe(true);
  const municipalities = await (await request.get("/api/v1/address/municipalities?districtId=27")).json();
  expect(municipalities).toEqual(expect.arrayContaining([expect.objectContaining({ id: 307, wardCount: 32 })]));
  expect((await request.get("/api/v1/address/municipalities")).status()).toBe(422);
  expect((await request.get("/api/v1/admin/orders")).status()).toBe(401);
  const spec = await (await request.get("/api-docs/json")).json();
  expect(spec.openapi).toBe("3.0.3");
  expect(spec.paths["/api/v1/orders"].post).toBeDefined();
});
