"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { spawn } = require("node:child_process");
const path = require("node:path");

const root = path.join(__dirname, "..");
let child;
let port;

function request(pathname, { method = "GET", host = "127.0.0.1" } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: "127.0.0.1", port, path: pathname, method, headers: { Host: host } }, (res) => {
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on("error", reject);
    req.end();
  });
}

test.before(async () => {
  child = spawn(process.execPath, [path.join(root, "scripts", "serve.js")], {
    cwd: root,
    env: { ...process.env, PORT: "0" },
    stdio: ["ignore", "pipe", "pipe"]
  });
  port = await new Promise((resolve, reject) => {
    let output = "";
    const timer = setTimeout(() => reject(new Error(`server timeout: ${output}`)), 5000);
    child.stdout.on("data", (chunk) => {
      output += chunk;
      const match = output.match(/READY http:\/\/127\.0\.0\.1:(\d+)/);
      if (match) { clearTimeout(timer); resolve(Number(match[1])); }
    });
    child.once("exit", (code) => { clearTimeout(timer); reject(new Error(`server exited ${code}: ${output}`)); });
  });
});

test.after(() => { child?.kill(); });

test("開發伺服器只提供公開靜態檔並使用安全標頭", async () => {
  const index = await request("/");
  assert.equal(index.status, 200);
  assert.match(index.headers["content-type"], /^text\/html/);
  assert.equal(index.headers["x-content-type-options"], "nosniff");
  assert.equal(index.headers["referrer-policy"], "no-referrer");
  assert.match(index.headers["content-security-policy"], /default-src 'self'/);
  assert.equal(index.headers["cache-control"], "no-store");

  for (const pathname of ["/package.json", "/package-lock.json", "/README.md", "/tests/e2e.test.js", "/.git/config", "/scripts/serve.js", "/node_modules/playwright-core/package.json"]) {
    assert.equal((await request(pathname)).status, 404, pathname);
  }
  assert.equal((await request("/app.js")).status, 200);
  assert.equal((await request("/accessibility.js")).status, 200);
  assert.equal((await request("/assets/questions/q001.webp")).status, 200);

  const head = await request("/", { method: "HEAD" });
  assert.equal(head.status, 200);
  assert.equal(head.body.length, 0);
  const post = await request("/", { method: "POST" });
  assert.equal(post.status, 405);
  assert.equal(post.headers.allow, "GET, HEAD");
  assert.equal((await request("/", { host: "evil.example" })).status, 403);
});
