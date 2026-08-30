const express = require("express");
const { requireBasicAuth } = require("./auth");
const { createStore } = require("./store");

const DEFAULT_MAX_BYTES = 100 * 1024 * 1024;

function createApp({ token, dataDir, maxBytes = DEFAULT_MAX_BYTES }) {
  if (!token) {
    throw new Error("token is required");
  }
  if (!dataDir) {
    throw new Error("dataDir is required");
  }

  const app = express();
  app.locals.token = token;
  app.locals.dataDir = dataDir;
  app.locals.maxBytes = maxBytes;

  const store = createStore(dataDir);

  app.get("/health", (req, res) => {
    res.status(200).type("text/plain").send("ok");
  });

  app.get("/latest.zip", requireBasicAuth(token), (req, res) => {
    if (!store.hasFile()) {
      return res.status(404).json({ error: "no file yet" });
    }
    res.set({
      "Content-Type": "application/zip",
      "Content-Disposition": 'attachment; filename="latest.zip"',
    });
    store.createReadStream().pipe(res);
  });

  return app;
}

module.exports = { createApp, DEFAULT_MAX_BYTES };
