const { test } = require("node:test");
const assert = require("node:assert/strict");
const { startServer } = require("../src/server");

test("missing AUTH_TOKEN does not listen", () => {
  const calls = [];
  const result = startServer(
    { PORT: "3000" },
    {
      createApp: () => ({ listen: () => calls.push("listen") }),
      logError: () => {},
    }
  );
  assert.equal(result.ok, false);
  assert.equal(result.exitCode, 1);
  assert.equal(calls.length, 0);
});

test("empty AUTH_TOKEN does not listen", () => {
  const calls = [];
  const result = startServer(
    { AUTH_TOKEN: "", PORT: "3000" },
    {
      createApp: () => ({ listen: () => calls.push("listen") }),
      listen: () => calls.push("listen"),
      logError: () => {},
    }
  );
  assert.equal(result.ok, false);
  assert.equal(result.exitCode, 1);
  assert.equal(calls.length, 0);
});

test("valid env listens and returns ok", () => {
  const listenCalls = [];
  let createAppOpts;
  const fakeApp = {};
  const result = startServer(
    { AUTH_TOKEN: "t", PORT: "8080", DATA_DIR: "/tmp/x" },
    {
      createApp: (opts) => {
        createAppOpts = opts;
        return fakeApp;
      },
      listen: (app, port) => listenCalls.push({ app, port }),
    }
  );
  assert.deepEqual(result, { ok: true, exitCode: 0 });
  assert.equal(listenCalls.length, 1);
  assert.equal(listenCalls[0].port, 8080);
  assert.equal(listenCalls[0].app, fakeApp);
  assert.equal(createAppOpts.dataDir, "/tmp/x");
  assert.equal(createAppOpts.token, "t");
});
