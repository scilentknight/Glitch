"use client";
import { renewSession } from "@/components/commerce/client";

/** Reuse cookie/session rotation for binary uploads and protected attachments. */
export async function binaryRequest(url, options = {}) {
  const run = () => fetch(url, { cache: "no-store", credentials: "same-origin", ...options });
  let res = await run();
  if (res.status === 401 && (await renewSession())) res = await run();
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.summary?.join(" · ") || data.message || "Transfer failed. Try again.");
  }
  return res;
}
export async function download(url, name, options) {
  const response = await binaryRequest(url, options),
    blob = await response.blob(),
    src = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = src;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(src), 10000);
}
