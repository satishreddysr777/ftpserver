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
