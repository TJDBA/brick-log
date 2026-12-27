import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import next from "next";
import { normalizeBasePath, stripBasePath } from "./base-path.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const dev = process.argv.includes("--dev");
const port = Number(process.env.PORT?.trim() || "3000");
const host = process.env.HOST?.trim() || "0.0.0.0";
const basePath = normalizeBasePath(process.env.BASE_PATH);

const RELATIVE_PREFIXES = [
  "/_next/",
  "/icons/",
  "/zxing/",
  "/manifest.webmanifest",
  "/favicon.ico",
  "/icon.png",
  "/og.jpg",
  "/sw.js",
  "/api/",
];

function rewriteBody(body, contentType) {
  let text = body;
  if (contentType.includes("text/css")) {
    text = text.replaceAll("url(/_next/static/", "url(../");
    text = text.replaceAll('url("/_next/static/', 'url("../');
    text = text.replaceAll("url('/_next/static/", "url('../");
  }
  if (contentType.includes("javascript") || contentType.includes("ecmascript")) {
    text = text.replaceAll('r.p="/_next/"', 'r.p="./_next/"');
    text = text.replaceAll("r.p='/_next/'", "r.p='./_next/'");
  }
  if (contentType.includes("text/html") || contentType.includes("text/x-component") || contentType.includes("javascript")) {
    for (const prefix of RELATIVE_PREFIXES) {
      text = text.replaceAll(`"${prefix}`, `".${prefix}`);
      text = text.replaceAll(`'${prefix}`, `'.${prefix}`);
      text = text.replaceAll(`\\"${prefix}`, `\\".${prefix}`);
    }
  }
  return text;
}

function shouldRewrite(contentType) {
  return (
    contentType.includes("text/html") ||
    contentType.includes("text/css") ||
    contentType.includes("javascript") ||
    contentType.includes("ecmascript") ||
    contentType.includes("text/x-component")
  );
}

const app = next({ dev, dir: root, hostname: host, port });
const handle = app.getRequestHandler();
await app.prepare();

createServer((req, res) => {
  const incoming = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  if (basePath && incoming.pathname === basePath) {
    res.writeHead(308, { Location: `${basePath}/${incoming.search}` });
    res.end();
    return;
  }

  const stripped = stripBasePath(incoming.pathname, basePath);
  req.url = `${stripped}${incoming.search}`;

  const chunks = [];
  const originalWrite = res.write.bind(res);
  const originalEnd = res.end.bind(res);
  let rewriting = false;

  const asBuffer = (chunk, encoding) => {
    if (chunk == null || typeof chunk === "function") return null;
    if (Buffer.isBuffer(chunk)) return chunk;
    return Buffer.from(chunk, typeof encoding === "string" ? encoding : "utf8");
  };

  res.write = (chunk, encoding, callback) => {
    const type = String(res.getHeader("content-type") || "");
    if (!rewriting && shouldRewrite(type)) rewriting = true;
    if (!rewriting) return originalWrite(chunk, encoding, callback);
    const buffer = asBuffer(chunk, encoding);
    if (buffer) chunks.push(buffer);
    const done = typeof encoding === "function" ? encoding : callback;
    if (typeof done === "function") done();
    return true;
  };

  res.end = (chunk, encoding, callback) => {
    const type = String(res.getHeader("content-type") || "");
    if (!rewriting && shouldRewrite(type)) rewriting = true;
    if (!rewriting) return originalEnd(chunk, encoding, callback);
    const buffer = asBuffer(chunk, encoding);
    if (buffer) chunks.push(buffer);
    const rewritten = rewriteBody(Buffer.concat(chunks).toString("utf8"), type);
    const out = Buffer.from(rewritten);
    if (!res.headersSent) res.setHeader("content-length", String(out.length));
    const done = typeof chunk === "function" ? chunk : typeof encoding === "function" ? encoding : callback;
    return originalEnd(out, done);
  };

  Promise.resolve(handle(req, res)).catch((error) => {
    console.error(error);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.end("Internal Server Error");
    }
  });
}).listen(port, host, () => {
  const where = basePath ? `${basePath}/` : "/";
  console.log(`Brick Log listening on http://${host}:${port}${where}`);
});
