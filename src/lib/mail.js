import nodemailer from "nodemailer";
import { createHash } from "node:crypto";
import { env } from "./env.js";

let transport;

/** @param {string} value Plain, potentially user-supplied text. @returns {string} HTML-safe text. */
export function escapeMailText(value) {
  const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  return String(value).replace(/[&<>"']/g, (char) => entities[char]);
}

/**
 * Deliver a transactional message with both readable plain text and branded
 * HTML. Only the envelope address is passed to the SMTP transport as a recipient.
 * @param {string} to Single verified/syntactically validated mailbox.
 * @param {string} subject Message subject.
 * @param {string} text Plain text message; escaped before interpolation.
 * @param {string} [jobKey] Stable outbox event identifier for SMTP retries.
 * @returns {Promise<void>}
 */
export async function sendMail(to, subject, text, jobKey) {
  transport ??= nodemailer.createTransport({
    host: env.MAIL_HOST,
    port: Number(env.MAIL_PORT),
    secure: Number(env.MAIL_PORT) === 465 || env.MAIL_ENCRYPTION === "ssl",
    requireTLS: env.MAIL_ENCRYPTION === "tls" || env.MAIL_ENCRYPTION === "starttls",
    ...(env.MAIL_USERNAME && env.MAIL_PASSWORD ? {
      auth: { user: env.MAIL_USERNAME, pass: env.MAIL_PASSWORD },
    } : {}),
    connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: 15000,
    disableFileAccess: true, disableUrlAccess: true,
  });
  const cleanSubject = String(subject).replace(/[\r\n]/g, " ");
  await transport.sendMail({
    ...(jobKey ? {messageId:`<glitch-${createHash("sha256").update(jobKey).digest("hex")}@${env.MAIL_FROM_ADDRESS.split("@").pop()}>`} : {}),
    from: { name: env.MAIL_FROM_NAME, address: env.MAIL_FROM_ADDRESS },
    to: { name: "", address: to },
    subject: cleanSubject, text,
    html: `<!doctype html><html lang="en"><body style="margin:0;padding:24px;background:#000;color:#e6e6e6;font-family:Arial,sans-serif"><div style="max-width:520px;margin:auto;padding:28px;background:#1c1c1c;border-top:4px solid #00ff88"><p style="color:#00ff88;font-size:22px;font-weight:bold;letter-spacing:3px">GLITCH</p><h1 style="font-size:21px">${escapeMailText(cleanSubject)}</h1><p style="font-size:16px;line-height:1.6">${escapeMailText(text).replace(/\r?\n/g, "<br>")}</p><p style="margin-top:32px;color:#aaa;letter-spacing:2px">DEFY THE CODE</p></div></body></html>`,
  });
}
