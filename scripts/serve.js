"use strict";

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const realRoot = fs.realpathSync.native(root);
const requestedPort = process.env.PORT === undefined ? 4173 : Number(process.env.PORT);
const port = Number.isInteger(requestedPort) && requestedPort >= 0 ? requestedPort : 4173;
const rootFiles = new Set(["index.html", "app.js", "questions.js", "accessibility.js", "style.css", "robots.txt", ".nojekyll"]);
const mime = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".webp": "image/webp",
  ".txt": "text/plain; charset=utf-8"
};
const securityHeaders = {
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self' data:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  "Referrer-Policy": "no-referrer",
  "Cache-Control": "no-store",
  "X-Frame-Options": "DENY"
};

function allowedRelative(relative) {
  if (rootFiles.has(relative)) return true;
  return /^assets\/questions\/[A-Za-z0-9._-]+\.webp$/.test(relative);
}

function candidate(rawUrl) {
  const rawPath = String(rawUrl || "/").split(/[?#]/, 1)[0];
  let decoded;
  try { decoded = decodeURIComponent(rawPath); } catch { return { status: 400 }; }
  if (decoded.includes("\0") || decoded.includes("\\")) return { status: 404 };
  decoded = decoded === "/" ? "/index.html" : decoded;
  const relativeInput = decoded.replace(/^\/+/, "");
  const segments = relativeInput.split("/");
  if (!relativeInput || segments.some((segment) => !segment || segment === "." || segment === "..") || !allowedRelative(relativeInput)) {
    return { status: 404 };
  }
  const filename = path.resolve(root, relativeInput);
  const relative = path.relative(root, filename);
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) return { status: 404 };
  if (!fs.existsSync(filename) || !fs.statSync(filename).isFile()) return { status: 404 };
  const realFilename = fs.realpathSync.native(filename);
  const realRelative = path.relative(realRoot, realFilename);
  if (!realRelative || realRelative.startsWith("..") || path.isAbsolute(realRelative)) return { status: 404 };
  return { status: 200, filename: realFilename };
}

function applySecurityHeaders(response) {
  Object.entries(securityHeaders).forEach(([name, value]) => response.setHeader(name, value));
}

function createServer() {
  return http.createServer((request, response) => {
    applySecurityHeaders(response);
    const host = String(request.headers.host || "");
    if (!/^(?:127\.0\.0\.1|localhost)(?::\d+)?$/i.test(host)) {
      response.writeHead(403).end("forbidden");
      return;
    }
    if (!['GET', 'HEAD'].includes(request.method)) {
      response.setHeader("Allow", "GET, HEAD");
      response.writeHead(405).end("method not allowed");
      return;
    }
    const result = candidate(request.url);
    if (result.status !== 200) {
      response.writeHead(result.status).end(result.status === 400 ? "bad request" : "not found");
      return;
    }
    response.setHeader("Content-Type", mime[path.extname(result.filename)] || "application/octet-stream");
    const size = fs.statSync(result.filename).size;
    response.setHeader("Content-Length", String(size));
    response.writeHead(200);
    if (request.method === "HEAD") response.end();
    else fs.createReadStream(result.filename).pipe(response);
  });
}

if (require.main === module) {
  const server = createServer();
  server.listen(port, "127.0.0.1", () => console.log(`READY http://127.0.0.1:${server.address().port}`));
}

module.exports = { allowedRelative, candidate, createServer };
