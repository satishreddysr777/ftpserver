const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const { createApp } = require("../src/app");

function app() {
  return createApp({ token: "secret", dataDir: "/tmp/zip-store-test" });
}

function makeApp() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "zip-store-"));
  return createApp({ token: "secret", dataDir });
}

test("GET /health succeeds without auth", async () => {
  const res = await request(app()).get("/health");
  assert.equal(res.status, 200);
  assert.equal(res.text, "ok");
});

test("GET /latest.zip without auth returns 401", async () => {
  const res = await request(app()).get("/latest.zip");
  assert.equal(res.status, 401);
  assert.equal(res.headers["www-authenticate"], 'Basic realm="zip-store"');
  assert.deepEqual(res.body, { error: "unauthorized" });
});

test("GET /latest.zip with wrong password returns 401", async () => {
  const res = await request(app())
    .get("/latest.zip")
    .auth("user", "wrong");
  assert.equal(res.status, 401);
  assert.equal(res.headers["www-authenticate"], 'Basic realm="zip-store"');
});

test("GET /latest.zip with correct password and no file returns 404", async () => {
  const res = await request(makeApp())
    .get("/latest.zip")
    .auth("user", "secret");
  assert.equal(res.status, 404);
  assert.deepEqual(res.body, { error: "no file yet" });
});

function zipBuffer(marker) {
  return Buffer.concat([Buffer.from("PK"), Buffer.from(marker)]);
}

function downloadZip(a, url) {
  return request(a)
    .get(url)
    .auth("anyone", "secret")
    .buffer(true)
    .parse((res, callback) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => callback(null, Buffer.concat(chunks)));
    });
}

test("POST /upload then GET /download keeps the uploaded name", async () => {
  const a = makeApp();
  const body = zipBuffer("one");
  const up = await request(a)
    .post("/upload")
    .auth("user", "secret")
    .attach("file", body, "backup.zip");
  assert.equal(up.status, 200);
  assert.deepEqual(up.body, { ok: true, size: body.length, name: "backup.zip" });

  const down = await downloadZip(a, "/download");
  assert.equal(down.status, 200);
  assert.equal(down.headers["content-type"], "application/zip");
  assert.match(down.headers["content-disposition"], /backup\.zip/);
  assert.deepEqual(down.body, body);

  const named = await downloadZip(a, "/backup.zip");
  assert.equal(named.status, 200);
  assert.deepEqual(named.body, body);
});

test("GET /latest.zip works when dataDir has a dot segment", async () => {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), "zip-store-"));
  const dataDir = path.join(parent, ".worktrees", "data");
  const a = createApp({ token: "secret", dataDir });
  const body = zipBuffer("dot");
  await request(a)
    .post("/upload")
    .auth("user", "secret")
    .attach("file", body, "d.zip");
  const down = await downloadZip(a, "/download");
  assert.equal(down.status, 200);
  assert.deepEqual(down.body, body);
});

test("second upload replaces the first and uses the new name", async () => {
  const a = makeApp();
  await request(a)
    .post("/upload")
    .auth("user", "secret")
    .attach("file", zipBuffer("old"), "a.zip");
  const second = zipBuffer("new");
  await request(a)
    .post("/upload")
    .auth("user", "secret")
    .attach("file", second, "b.zip");
  const down = await downloadZip(a, "/b.zip");
  assert.equal(down.status, 200);
  assert.match(down.headers["content-disposition"], /b\.zip/);
  assert.deepEqual(down.body, second);
  const old = await request(a).get("/a.zip").auth("user", "secret");
  assert.equal(old.status, 404);
});

test("POST /upload of a .txt returns 400", async () => {
  const res = await request(makeApp())
    .post("/upload")
    .auth("user", "secret")
    .attach("file", Buffer.from("hello"), "notes.txt");
  assert.equal(res.status, 400);
  assert.deepEqual(res.body, { error: "only .zip files allowed" });
});

test("POST /upload with .zip name but non-zip bytes returns 400", async () => {
  const res = await request(makeApp())
    .post("/upload")
    .auth("user", "secret")
    .attach("file", Buffer.from("hello"), "fake.zip");
  assert.equal(res.status, 400);
  assert.deepEqual(res.body, { error: "only .zip files allowed" });
});

test("POST /upload without auth returns 401", async () => {
  const res = await request(makeApp())
    .post("/upload")
    .attach("file", zipBuffer("x"), "a.zip");
  assert.equal(res.status, 401);
});

test("POST /upload over maxBytes returns 413", async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "zip-store-"));
  const a = createApp({ token: "secret", dataDir, maxBytes: 16 });
  const body = Buffer.concat([Buffer.from("PK"), Buffer.alloc(32, 0x41)]);
  const res = await request(a)
    .post("/upload")
    .auth("user", "secret")
    .attach("file", body, "big.zip");
  assert.equal(res.status, 413);
  assert.deepEqual(res.body, { error: "file too large" });
});

test("GET / is public HTML", async () => {
  const res = await request(makeApp()).get("/");
  assert.equal(res.status, 200);
  assert.match(res.headers["content-type"], /html/);
  assert.match(res.text, /password/i);
  assert.doesNotMatch(res.text, /secret/);
});

test("GET / mentions file stored when a zip exists", async () => {
  const a = makeApp();
  await request(a)
    .post("/upload")
    .auth("user", "secret")
    .attach("file", zipBuffer("page"), "p.zip");
  const res = await request(a).get("/");
  assert.match(res.text, /file stored/i);
});
