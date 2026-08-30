const { createApp } = require("./app");

function startServer(env, deps = {}) {
  const buildApp = deps.createApp || createApp;
  const logError = deps.logError || ((msg) => console.error(msg));

  if (!env.AUTH_TOKEN) {
    logError("AUTH_TOKEN is required");
    return { ok: false, exitCode: 1 };
  }

  const app = buildApp({
    token: env.AUTH_TOKEN,
    dataDir: env.DATA_DIR || "/data",
  });

  const port = Number(env.PORT) || 3000;
  if (deps.listen) {
    deps.listen(app, port);
  } else {
    app.listen(port, () => {
      console.log("listening on " + port);
    });
  }
  return { ok: true, exitCode: 0 };
}

if (require.main === module) {
  const result = startServer(process.env);
  if (!result.ok) {
    process.exit(result.exitCode);
  }
}

module.exports = { startServer };
