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
