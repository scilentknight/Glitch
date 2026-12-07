// Optional, loopback-only SMTP capture for development without Docker.
// The inbox never relays messages or persists OTPs to disk.
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { SMTPServer } from "smtp-server";
import { simpleParser } from "mailparser";

const mail = [];
const smtp = new SMTPServer({
  disabledCommands: ["AUTH", "STARTTLS"],
  authOptional: true,
  size: 2 * 1024 * 1024,
  onData(stream, session, done) {
    simpleParser(stream).then(message => {
      if (stream.sizeExceeded) return done(new Error("Message too large"));
      mail.unshift({ ID: randomUUID(), To: session.envelope.rcptTo.map(r => ({ Address: r.address })),
        Subject: message.subject, Text: message.text ?? "", Created: new Date().toISOString() });
      if (mail.length > 100) mail.pop();
      done();
    }, done);
  },
});
const http = createServer((req, res) => {
  const url = new URL(req.url, "http://127.0.0.1:8025");
  if (!["127.0.0.1:8025", "localhost:8025"].includes(req.headers.host)) { res.writeHead(403).end(); return; }
  if (req.method !== "GET") { res.writeHead(405).end(); return; }
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (url.pathname === "/") {
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.end(["GLITCH / LOCAL MAIL", "Refresh to see the last 100 captured messages. Nothing is sent externally.", "",
      ...mail.map(m => `${m.Created}  → ${m.To.map(t => t.Address).join(", ")}\n${m.Subject}\n\n${m.Text}\n${"─".repeat(36)}`)].join("\n\n"));
    return;
  }
  res.setHeader("Content-Type", "application/json");
  if (url.pathname === "/api/v1/messages") {
    res.end(JSON.stringify({ messages: mail.map(({ ID, To, Subject, Created }) => ({ ID, To, Subject, Created })), total: mail.length }));
  } else {
    const message = mail.find(m => url.pathname === `/api/v1/message/${m.ID}`);
    res.writeHead(message ? 200 : 404).end(JSON.stringify(message || { message: "Message not found" }));
  }
});
smtp.listen(1025, "127.0.0.1");
http.listen(8025, "127.0.0.1", () => console.log("Local development inbox: http://127.0.0.1:8025"));
for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => { smtp.close(); http.close(); });
