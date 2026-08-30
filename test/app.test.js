const { test } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const { createApp } = require("../src/app");

function app() {
  return createApp({ token: "secret", dataDir: "/tmp/zip-store-test" });
}

test("GET /health succeeds without auth", async () => {
  const res = await request(app()).get("/health");
  assert.equal(res.status, 200);
  assert.equal(res.text, "ok");
});
