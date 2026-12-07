import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { HttpError } from "@/lib/api";

/** Read a bounded binary request before invoking third-party parsers. @param {Request} request @param {number} limit */
export async function binary(request, limit) {
  if (Number(request.headers.get("content-length")) > limit)
    throw new HttpError(413, "File too large");
  const reader = request.body?.getReader();
  if (!reader) throw new HttpError(400, "Missing file");
  let length = 0;
  const chunks = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > limit) {
      await reader.cancel();
      throw new HttpError(413, "File too large");
    }
    chunks.push(value);
  }
  if (!length) throw new HttpError(400, "Empty file");
  return Buffer.concat(chunks);
}
/** Decode raster pixels, strip metadata and persist immutable WebP assets. @param {Request} request */
export async function ingestImage(request) {
  const bytes = await binary(request, 8 * 1024 * 1024);
  const mime = request.headers.get("content-type")?.split(";")[0];
  if (!["image/jpeg", "image/png", "image/webp", "image/avif"].includes(mime))
    throw new HttpError(415, "Use JPG, PNG, AVIF or WebP");
  let data;
  try {
    const src = sharp(bytes, { limitInputPixels: 24_000_000, failOn: "error" }),
      meta = await src.metadata();
    if (!["jpeg", "png", "webp", "heif"].includes(meta.format) || meta.pages > 1) throw new Error();
    data = await src
      .rotate()
      .resize({ width: 1920, height: 2400, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 84 })
      .toBuffer();
  } catch {
    throw new HttpError(422, "File could not be decoded as a supported still image", {
      image: ["Choose a raster image under 24 megapixels and 8 MB"],
    });
  }
  const filename = `${randomUUID()}.webp`,
    dir = path.join(process.cwd(), "public", "uploads");
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, filename), data, { flag: "wx" });
  return { url: `/media/${filename}` };
}
