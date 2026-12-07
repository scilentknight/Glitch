import { expect,test } from "@playwright/test";

test("category tabs stay in place, filters survive reload, and search is keyboard accessible",async({page,request})=>{
  const {categories}=await (await request.get("/api/v1/categories")).json();
  const category=categories.find(c=>c.count>0);
  expect(category).toBeTruthy();
  await page.goto("/shop");
  await page.getByRole("navigation",{name:"Catalog categories"}).getByRole("link",{name:category.name,exact:true}).click();
  await expect(page).toHaveURL(new RegExp(`category=${category.slug}`));
  await expect(page.locator(".product-card").first()).toBeVisible();
  await page.getByRole("button",{name:"Filters",exact:true}).click();
  await page.getByLabel("In-stock items only").check();
  await page.getByRole("button",{name:"Apply filters"}).click();
  await expect(page).toHaveURL(/inStock=1/);
  await page.reload();
  await expect(page.getByRole("navigation",{name:"Catalog categories"}).getByRole("link",{name:category.name,exact:true})).toHaveAttribute("aria-current","true");
  await page.getByRole("button",{name:"Search catalog"}).click();
  await page.getByRole("combobox",{name:"Search products and categories"}).fill(category.name);
  await expect(page.getByRole("listbox").getByRole("option").first()).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button",{name:"Search catalog"}).click();
  await expect(page.getByRole("option",{name:new RegExp(category.name)})).toBeVisible();
});

test("public catalog validates query bounds and distinguishes an empty result from an unavailable product",async({request})=>{
  const filtered=await request.get("/api/v1/products?minPrice=200&maxPrice=100");
  expect(filtered.status()).toBe(422);
  expect((await filtered.json()).errors.maxPrice).toBeTruthy();
  expect((await request.get("/api/v1/products?page=0")).status()).toBe(422);
  expect((await request.get("/api/v1/search?q=")).status()).toBe(422);
  expect((await request.get("/api/v1/drops?status=INVALID")).status()).toBe(422);
  const empty=await request.get("/api/v1/products?q=nonexistent-storefront-test-prefix");
  expect(await empty.json()).toMatchObject({products:[],page:1,pageSize:12,total:0});
  expect((await request.get("/api/v1/products/nonexistent-storefront-test-item")).status()).toBe(404);
});
