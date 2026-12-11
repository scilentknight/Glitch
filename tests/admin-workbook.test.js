import { beforeAll, describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import {
  makeTemplate,
  assessRows,
  extractRows,
  errorWorkbook,
  checkArchive,
} from "../src/lib/admin/workbook.js";
import { makeInvoice } from "../src/lib/admin/invoice.js";
import {
  adminData,
  adminPolicy,
  addressLines,
  dropStatus,
  listQuery,
} from "../src/lib/admin/policies.js";
import { tableUrl } from "../src/lib/admin/directory.js";

const categories = [{ id: 17, slug: "outerwear" }];
let template, rows;
beforeAll(async () => {
  template = await makeTemplate(["outerwear"]);
  rows = await extractRows(template);
});
describe("Excel product intake", () => {
  it("round trips a real template, retains worksheet row numbers and converts NPR to paisa", () => {
    expect(rows.map((v) => [v.row, v.price, v.sku])).toEqual([
      [2, 480000, "FIELD-CBN-M"],
      [3, 480000, "FIELD-CBN-L"],
    ]);
    expect(assessRows(rows, categories, [], []).map((r) => [r.categoryId, r.errors])).toEqual([
      [17, []],
      [17, []],
    ]);
  });
  it("reports all applicable problems with unknown categories, duplicate SKUs and repeated options", () => {
    const data = assessRows(
      [rows[0], { ...rows[0], row: 9 }],
      [],
      [],
      [{ sku: rows[0].sku.toLowerCase() }],
    );
    for (const row of data)
      expect(row.errors.join(" ")).toMatch(
        /Unknown category.*Duplicate SKU.*SKU already exists.*color and size/,
      );
  });
  it("preserves existing metadata and refuses archived products", () => {
    const r = rows[0];
    expect(
      assessRows(
        [r],
        categories,
        [{ ...r, name: "Old title", categoryId: 17, deletedAt: new Date(), variants: [] }],
        [],
      )[0].errors.join(" "),
    ).toMatch(/archived.*same product name/);
    expect(
      assessRows([r, { ...rows[1], name: "Another title" }], categories, [], [])[1].errors.join(
        " ",
      ),
    ).toContain("same product name");
  });
  it("rejects formulas while keeping the original source row in a downloadable report", async () => {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(template);
    wb.getWorksheet("Products").getCell("H3").value = { formula: "SUM(1,2)", result: 3 };
    const r = assessRows(
      await extractRows(Buffer.from(await wb.xlsx.writeBuffer())),
      categories,
      [],
      [],
    );
    expect(r[1].errors.join(" ")).toMatch(/plain text.*Price must/);
    const report = new ExcelJS.Workbook();
    await report.xlsx.load(await errorWorkbook(r));
    expect(report.getWorksheet("Errors").getCell("A2").value).toBe(3);
  });
  it("rejects malformed or oversized workbooks", async () => {
    expect(() => checkArchive(Buffer.from("not a workbook"))).toThrow();
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(template);
    wb.getWorksheet("Products").getCell("A1002").value = "extra";
    await expect(extractRows(Buffer.from(await wb.xlsx.writeBuffer()))).rejects.toThrow(
      "Maximum 1000",
    );
  });
});
describe("admin field contracts", () => {
  it("aggregates child errors and excludes unexpected transport fields", () => {
    const body = {
      name: "Shell",
      slug: "shell",
      categoryId: 1,
      description: "Shell",
      images: [],
      status: "ACTIVE",
      variants: [
        { sku: "SKU", options: [{ attributeId: 1, valueId: 2 }], price: 10, stock: 0 },
      ],
      passwordHash: "never persist",
    };
    expect(adminData("products", body)).not.toHaveProperty("passwordHash");
    const bad = adminPolicy("products").validate({
      ...body,
      images: [{ url: "https://other.invalid/img.jpg", alt: "" }],
      variants: [body.variants[0], body.variants[0]],
    });
    expect(Object.keys(bad.errors)).toEqual(
      expect.arrayContaining([
        "images.0.alt",
        "images.0.url",
        "variants.1.sku",
        "variants.1.options",
      ]),
    );
  });
  it("rejects invalid date order, unsupported request fields and excessive pagination", () => {
    expect(
      adminPolicy("drops").validate({
        name: "Drop",
        startsAt: "2026-03-04T00:00:00Z",
        endsAt: "2026-03-03T00:00:00Z",
        enabled: true,
        productIds: [],
      }).errors.endsAt,
    ).toBeDefined();
    expect(listQuery.safeParse({ pageSize: "101" }).success).toBe(false);
    expect(listQuery.safeParse({ arbitrary: 1 }).success).toBe(false);
    expect(tableUrl("orders", { q: "a&b", page: 4 }, { q: "", page: 1 })).toBe(
      "/admin/orders?page=1",
    );
    const drop = { startsAt: "2026-03-04T00:00:00Z", endsAt: "2026-03-05T00:00:00Z" };
    expect(dropStatus(drop, Date.parse(drop.startsAt))).toBe("LIVE");
    expect(dropStatus(drop, Date.parse(drop.endsAt))).toBe("PAST");
  });
  it("supports historical address shapes and emits multipage binary invoices", async () => {
    const a = {
      fullName: "रिता राई",
      street: "Ring Road",
      ward: 7,
      district: { name: "Kathmandu" },
      provinceName: "Bagmati",
      municipality: "Kathmandu",
      phone: "+9779800000000",
    };
    expect(addressLines(a)).toContain("Kathmandu, Bagmati, Nepal");
    const invoice = await makeInvoice({
      number: "GL-123",
      createdAt: new Date(),
      email: "rita@example.org",
      addressSnapshot: a,
      shippingMethod: "STANDARD",
      status: "SHIPPED",
      subtotal: 30000,
      discount: 100,
      shipping: 200,
      total: 30100,
      items: Array.from({ length: 60 }, (_, i) => ({
        name: `Product ${i}`,
        sku: `P${i}`,
        size: "M",
        color: "Black",
        price: 500,
        quantity: 1,
      })),
    });
    expect(invoice.toString("ascii", 0, 5)).toBe("%PDF-");
    expect(invoice.toString("latin1")).toContain("/FontFile2");
    expect(invoice.toString("latin1").match(/\/Type \/Page\b/g).length).toBeGreaterThan(1);
  }, 45000);
});
