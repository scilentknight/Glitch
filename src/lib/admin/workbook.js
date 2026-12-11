import ExcelJS from "exceljs";
import { formValidation } from "../validation/formValidation.js";
import { optionKey } from "../variants.js";

export const MAX_ROWS = 1000;
const columns = [
  "Product slug",
  "Product name",
  "Description",
  "Category slug",
  "Color",
  "Size",
  "SKU",
  "Price (NPR)",
  "Stock",
  "Status",
];
export const xlsxType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
function heading(sheet) {
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  sheet.getRow(1).font = { name: "Arial", bold: true, color: { argb: "FF000000" } };
  sheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF00FF88" } };
  sheet.getRow(1).height = 27;
}

/** Generate a real Excel template. Live downloads use actual category slugs. @param {string[]} categories */
export async function makeTemplate(categories) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "GLITCH";
  const s = wb.addWorksheet("Products");
  s.addRow(columns);
  s.columns.forEach((v, i) => {
    v.width = [26, 28, 48, 22, 18, 14, 24, 16, 12, 16][i];
  });
  const opts = wb.addWorksheet("Categories");
  opts.addRow(["Category slug"]);
  categories.forEach((x) => opts.addRow([x]));
  opts.getColumn(1).width = 30;
  const category = categories[0] || "outerwear";
  s.addRow([
    "field-shell",
    "Field Shell",
    "Ripstop shell with articulated sleeves.",
    category,
    "Carbon",
    "M",
    "FIELD-CBN-M",
    4800,
    12,
    "DRAFT",
  ]);
  s.addRow([
    "field-shell",
    "Field Shell",
    "Ripstop shell with articulated sleeves.",
    category,
    "Carbon",
    "L",
    "FIELD-CBN-L",
    4800,
    8,
    "DRAFT",
  ]);
  if (categories.length) {
    wb.definedNames.add(`'Categories'!$A$2:$A$${categories.length + 1}`, "CategorySlugs");
    s.dataValidations.add(`D2:D${MAX_ROWS + 1}`, {
      type: "list",
      allowBlank: false,
      formulae: ["CategorySlugs"],
      showErrorMessage: true,
      error: "Choose an existing category slug.",
    });
  }
  s.dataValidations.add(`J2:J${MAX_ROWS + 1}`, {
    type: "list",
    allowBlank: false,
    formulae: ['"DRAFT,ACTIVE,ARCHIVED"'],
    showErrorMessage: true,
    error: "Select a status.",
  });
  s.getColumn(8).numFmt = "#,##0.00";
  s.autoFilter = "A1:J1";
  heading(s);
  heading(opts);
  const guide = wb.addWorksheet("Instructions");
  guide.getColumn(1).width = 112;
  [
    "GLITCH / Catalog intake",
    "Replace the example rows before uploading. Keep the Products sheet and header names unchanged.",
    `Maximum ${MAX_ROWS} variants per workbook. Use plain text or numbers; formulas are not accepted.`,
    "One row = one new SKU. Rows with the same slug form one product; name, description, category and status must agree.",
    "Prices are in Nepalese rupees (up to two decimal places). Stock is a nonnegative whole number.",
    "Choose category slugs from the Categories sheet. Download a fresh template after adding categories.",
    "Preview checks all rows without writing. Import adds valid rows only. Existing SKUs are never overwritten.",
    "Download the error report, correct rejected rows, and resubmit those rows only.",
  ].forEach((t) => guide.addRow([t]));
  heading(guide);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

/** Reject unsafe or unusually large archives before ExcelJS expands XML. @param {Buffer} bytes */
export function checkArchive(bytes) {
  const fail = () => {
    throw new Error("Not a supported .xlsx workbook (maximum expanded size 24 MB).");
  };
  if (bytes.length < 22 || bytes.readUInt32LE(0) !== 0x04034b50) fail();
  const end = bytes.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
  if (end < 0 || end + 22 > bytes.length) fail();
  const count = bytes.readUInt16LE(end + 10);
  let pos = bytes.readUInt32LE(end + 16),
    total = 0;
  if (
    count > 256 ||
    !count ||
    bytes.readUInt16LE(end + 4) !== 0 ||
    bytes.readUInt16LE(end + 6) !== 0
  )
    fail();
  for (let i = 0; i < count; i++) {
    if (pos + 46 > end || bytes.readUInt32LE(pos) !== 0x02014b50) fail();
    total += bytes.readUInt32LE(pos + 24);
    if (total > 24 * 1024 * 1024 || bytes.readUInt16LE(pos + 8) & 1) fail();
    const n = bytes.readUInt16LE(pos + 28),
      name = bytes.toString("utf8", pos + 46, pos + 46 + n);
    if (/(^|\/)\.\.(\/|$)|vbaProject|externalLinks|embeddings/i.test(name)) fail();
    pos += 46 + n + bytes.readUInt16LE(pos + 30) + bytes.readUInt16LE(pos + 32);
  }
}

/** Decode one intake workbook, keeping source row numbers. @param {Buffer} bytes */
export async function extractRows(bytes) {
  checkArchive(bytes);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(bytes);
  const s = wb.getWorksheet("Products");
  if (
    !s ||
    columns.some(
      (name, i) =>
        s
          .getRow(1)
          .getCell(i + 1)
          .text.trim() !== name,
    )
  )
    throw new Error("Use the GLITCH Products worksheet and original headers.");
  if (s.rowCount > MAX_ROWS + 1) throw new Error(`Maximum ${MAX_ROWS} data rows per workbook.`);
  const rows = [];
  s.eachRow((row, number) => {
    if (number === 1) return;
    const cells = columns.map((_, i) => row.getCell(i + 1).value);
    if (cells.every((x) => x == null || x === "")) return;
    const errors = [];
    if (cells.some((x) => x != null && !["string", "number"].includes(typeof x)))
      errors.push("Use plain text or numbers, not formulas, dates, or links.");
    const [slug, name, description, category, color, size, sku, amount, stock, status] = cells.map(
      (x) => (typeof x === "string" || typeof x === "number" ? String(x).trim() : ""),
    );
    const price = /^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(amount)
      ? Math.round(Number(amount) * 100)
      : 0;
    if (!price) errors.push("Price must be a positive NPR amount with at most two decimal places.");
    rows.push({
      row: number,
      slug,
      name,
      description,
      category,
      color,
      size,
      sku: sku.toUpperCase(),
      price,
      stock: /^\d+$/.test(stock) ? Number(stock) : -1,
      status,
      errors,
    });
  });
  if (!rows.length) throw new Error("The Products sheet has no data rows.");
  return rows;
}
/** Map the workbook's Color and Size columns onto attributes of the same name.
 * Values must already exist in Attributes; the import never invents them.
 * @param {object} row @param {Array} attributes @returns {{options?:object[],optionKey?:string,errors:string[]}} */
function resolveOptions(row, attributes) {
  const errors = [],
    options = [];
  for (const [column, label] of [
    ["Color", row.color],
    ["Size", row.size],
  ]) {
    if (!label) continue;
    const attribute = attributes.find((a) => a.name.toLowerCase() === column.toLowerCase());
    const value = attribute?.values.find((v) => v.value.toLowerCase() === label.toLowerCase());
    if (!attribute) errors.push(`Create a “${column}” attribute before importing ${column} values.`);
    else if (!value) errors.push(`${column} “${label}” is not defined under Attributes.`);
    else options.push({ attributeId: attribute.id, valueId: value.id });
  }
  return errors.length || options.length < 2
    ? { errors }
    : { options, optionKey: optionKey(options), errors };
}
/** Validate DB-independent and DB-dependent policies in one preview/import path.
 * @param {Array} rows @param {Array} categories @param {Array} products @param {Array} knownSkus
 * @param {Array} [attributes] Attribute catalog; when given, rows resolve to option IDs. */
export function assessRows(rows, categories, products, knownSkus, attributes) {
  const cats = new Map(categories.map((x) => [x.slug.toLowerCase(), x.id])),
    db = new Map(products.map((x) => [x.slug.toLowerCase(), x]));
  const skus = new Set(knownSkus.map((v) => v.sku.toUpperCase())),
    seen = new Map(),
    pairs = new Map();
  const groups = new Map();
  for (const v of rows) {
    seen.set(v.sku, (seen.get(v.sku) || 0) + 1);
    const k = JSON.stringify([v.slug, v.color.toLowerCase(), v.size.toLowerCase()]);
    pairs.set(k, (pairs.get(k) || 0) + 1);
  }
  return rows.map((v) => {
    const errors = [...v.errors],
      categoryId = cats.get(v.category.toLowerCase()),
      product = db.get(v.slug);
    if (!categoryId) errors.push("Unknown category slug.");
    const checked = formValidation.adminProduct.validate({
      ...v,
      categoryId: categoryId || 1,
      variants: [v],
    });
    errors.push(...checked.summary);
    if (v.description.length > 16000) errors.push("Description is too long.");
    if (seen.get(v.sku) > 1) errors.push("Duplicate SKU in workbook.");
    if (skus.has(v.sku)) errors.push("SKU already exists.");
    const k = JSON.stringify([v.slug, v.color.toLowerCase(), v.size.toLowerCase()]);
    if (
      pairs.get(k) > 1 ||
      product?.variants.some(
        (x) =>
          x.color.toLowerCase() === v.color.toLowerCase() &&
          x.size.toLowerCase() === v.size.toLowerCase(),
      )
    )
      errors.push("This color and size already exists for the product.");
    const resolved = attributes ? resolveOptions(v, attributes) : { errors: [] };
    errors.push(...resolved.errors);
    if (
      resolved.optionKey &&
      !errors.some((e) => e.includes("color and size")) &&
      product?.variants.some((x) => x.optionKey === resolved.optionKey)
    )
      errors.push("This color and size already exists for the product.");
    if (product?.deletedAt) errors.push("Product is archived.");
    const identity = JSON.stringify([v.name, v.description, categoryId, v.status]);
    if (
      (product &&
        identity !==
          JSON.stringify([
            product.name,
            product.description,
            product.categoryId,
            product.status,
          ])) ||
      (groups.has(v.slug) && identity !== groups.get(v.slug))
    )
      errors.push(
        "Rows sharing a slug must use the same product name, description, category and status.",
      );
    if (!errors.length) groups.set(v.slug, identity);
    return { ...v, categoryId, options: resolved.options, optionKey: resolved.optionKey, errors };
  });
}
/** Produce the downloadable per-row failure report. @param {Array} rows */
export async function errorWorkbook(rows) {
  const wb = new ExcelJS.Workbook(),
    s = wb.addWorksheet("Errors");
  s.addRow(["Source row", "SKU", "Reason"]);
  s.columns.forEach((c, i) => {
    c.width = [14, 25, 100][i];
  });
  for (const v of rows) for (const e of v.errors) s.addRow([v.row, v.sku, e]);
  heading(s);
  return Buffer.from(await wb.xlsx.writeBuffer());
}
