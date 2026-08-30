const express = require("express");
const { requireBasicAuth } = require("./auth");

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

  app.get("/health", (req, res) => {
    res.status(200).type("text/plain").send("ok");
  });

  app.get("/latest.zip", requireBasicAuth(token), (req, res) => {
    res.status(404).json({ error: "no file yet" });
  });

  return app;
}

module.exports = { createApp, DEFAULT_MAX_BYTES };
