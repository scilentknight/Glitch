import PDFDocument from "pdfkit";
import path from "node:path";
import { addressLines } from "./policies.js";
import { variantLabel } from "../variants.js";

const money = (p) =>
  `NPR ${(p / 100).toLocaleString("en-NP", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const devanagari = /[\u0900-\u097f\ua8e0-\ua8ff]/u;
function printLines(doc, value, x, y, width) {
  doc.x = x;
  doc.y = y;
  for (const line of value.split("\n")) {
    const runs = line.match(
      /[\u0900-\u097f\ua8e0-\ua8ff\u200c\u200d]+|[^\u0900-\u097f\ua8e0-\ua8ff\u200c\u200d]+/gu,
    ) || [""];
    runs.forEach((s, i) =>
      doc
        .font(devanagari.test(s) ? "Nepali" : "Helvetica")
        .text(s, i === 0 ? x : undefined, undefined, { width, continued: i < runs.length - 1 }),
    );
  }
  doc.font("Helvetica");
}
/** Render from frozen order/address lines; prices are never sourced from today's catalog. */
export async function makeInvoice(order) {
  const doc = new PDFDocument({
    size: "A4",
    margin: 48,
    info: { Title: `Invoice ${order.number}`, Author: "GLITCH" },
  });
  doc.registerFont(
    "Nepali",
    path.join(
      process.cwd(),
      "src/lib/admin/invoice-fonts/noto-sans-devanagari-devanagari-400-normal.woff",
    ),
  );
  const done = new Promise((resolve, reject) => {
    const chunks = [];
    doc.on("data", (b) => chunks.push(b));
    doc.on("error", reject);
    doc.on("end", () => resolve(Buffer.concat(chunks)));
  });
  const left = 48,
    right = 547;
  doc
    .rect(0, 0, 596, 90)
    .fill("#141718")
    .font("Helvetica-Bold")
    .fontSize(31)
    .fillColor("#a9ffc7")
    .text("GLITCH", left, 26);
  doc
    .fillColor("white")
    .fontSize(10)
    .text("OPERATIONS / SALES INVOICE", 282, 40, { width: 265, align: "right" });
  doc.fillColor("#151819").fontSize(19).text(order.number, left, 120);
  doc
    .font("Helvetica")
    .fontSize(10)
    .text(
      new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "Asia/Kathmandu" }).format(
        new Date(order.createdAt),
      ),
    );
  doc.moveDown().font("Helvetica-Bold").text("SHIP TO");
  printLines(
    doc,
    [...addressLines(order.addressSnapshot), order.email].join("\n"),
    left,
    doc.y,
    490,
  );
  doc
    .moveDown()
    .text(`${order.shippingMethod} shipping   /   ${order.status.replaceAll("_", " ")}`);
  const heading = () => {
    const y = doc.y + 12;
    doc
      .rect(left, y, 499, 24)
      .fill("#e8f0ec")
      .fillColor("#161d19")
      .font("Helvetica-Bold")
      .fontSize(9);
    doc.text("ITEM / SKU", left + 8, y + 7, { lineBreak: false });
    doc.text("QTY", 322, y + 7, { lineBreak: false });
    doc.text("UNIT (NPR)", 357, y + 7, { width: 75, align: "right" });
    doc.text("LINE (NPR)", 438, y + 7, { width: 100, align: "right" });
    doc.y = y + 32;
  };
  heading();
  for (const item of order.items) {
    const label = `${item.name}\n${[item.sku, variantLabel(item)].filter(Boolean).join(" / ")}`;
    doc.font("Helvetica").fontSize(10);
    let height = doc.heightOfString(label, { width: 253 }) + (devanagari.test(label) ? 38 : 18);
    if (doc.y + height > 770) {
      doc.addPage();
      heading();
    }
    const y = doc.y;
    doc.fontSize(10);
    printLines(doc, label, left + 8, y, 253);
    height = Math.max(height, doc.y - y + 18);
    doc.text(String(item.quantity), 322, y, { width: 30 });
    doc.text(money(item.price).slice(4), 351, y, { width: 81, align: "right" });
    doc.text(money(item.price * item.quantity).slice(4), 436, y, { width: 102, align: "right" });
    doc
      .moveTo(left, y + height - 7)
      .lineTo(right, y + height - 7)
      .strokeColor("#dce1df")
      .stroke();
    doc.y = y + height;
  }
  if (doc.y + 135 > 770) doc.addPage();
  doc.moveDown();
  for (const [label, p] of [
    ["Subtotal", order.subtotal],
    ["Discount", -order.discount],
    ["Shipping", order.shipping],
    ["Invoice total", order.total],
  ]) {
    const y = doc.y;
    doc
      .font(label === "Invoice total" ? "Helvetica-Bold" : "Helvetica")
      .fontSize(11)
      .text(label, 272, y, { width: 100 });
    doc.text(money(p), 373, y, { width: 165, align: "right" }).moveDown(0.35);
  }
  doc
    .moveDown()
    .font("Helvetica")
    .fontSize(8)
    .fillColor("#516357")
    .text("GLITCH / KATHMANDU, NEPAL     •     ALL AMOUNTS IN NEPALESE RUPEES", left, doc.y);
  doc.end();
  return done;
}
