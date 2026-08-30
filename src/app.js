const path = require("node:path");
const fs = require("node:fs");
const express = require("express");
const multer = require("multer");
const { requireBasicAuth } = require("./auth");
const { createStore } = require("./store");

const DEFAULT_MAX_BYTES = 100 * 1024 * 1024;

function isZip(file) {
  if (!file || !file.originalname) return false;
  if (!file.originalname.toLowerCase().endsWith(".zip")) return false;
  if (!file.buffer || file.buffer.length < 2) return false;
  return file.buffer[0] === 0x50 && file.buffer[1] === 0x4b;
}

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
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxBytes },
  });

  app.get("/health", (req, res) => {
    res.status(200).type("text/plain").send("ok");
  });

  app.get("/", (req, res) => {
    const template = fs.readFileSync(
      path.join(__dirname, "..", "public", "index.html"),
      "utf8"
    );
    const status = store.hasFile()
      ? "file stored: " + store.currentName()
      : "";
    res
      .status(200)
      .type("html")
      .send(template.replace("<!--STATUS-->", status));
  });

  function sendStoredZip(res) {
    if (!store.hasFile()) {
      return res.status(404).json({ error: "no file yet" });
    }
    const name = store.currentName();
    const escaped = name.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
    res.sendFile(
      store.filePath(),
      {
        dotfiles: "allow",
        headers: {
          "Content-Type": "application/zip",
          "Content-Disposition": 'attachment; filename="' + escaped + '"',
          "Cache-Control": "private, no-store",
        },
      },
      (err) => {
        if (!err) return;
        if (res.headersSent) {
          res.destroy();
        } else {
          res.status(500).end();
        }
      }
    );
  }

  app.get("/download", requireBasicAuth(token), (req, res) => {
    sendStoredZip(res);
  });

  app.get("/latest.zip", requireBasicAuth(token), (req, res) => {
    sendStoredZip(res);
  });

  app.get("/:name", requireBasicAuth(token), (req, res) => {
    if (!store.hasFile()) {
      return res.status(404).json({ error: "no file yet" });
    }
    if (req.params.name !== store.currentName()) {
      return res.status(404).json({ error: "no file yet" });
    }
    sendStoredZip(res);
  });

  app.post(
    "/upload",
    requireBasicAuth(token),
    (req, res, next) => {
      upload.single("file")(req, res, (err) => {
        if (err && err.code === "LIMIT_FILE_SIZE") {
          return res.status(413).json({ error: "file too large" });
        }
        if (err) {
          return res.status(400).json({ error: "only .zip files allowed" });
        }
        next();
      });
    },
    (req, res) => {
      if (!isZip(req.file)) {
        return res.status(400).json({ error: "only .zip files allowed" });
      }
      let name;
      try {
        name = store.saveZip(req.file.buffer, req.file.originalname);
      } catch {
        return res.status(400).json({ error: "only .zip files allowed" });
      }
      res.status(200).json({ ok: true, size: req.file.buffer.length, name });
    }
  );

  return app;
}

module.exports = { createApp, DEFAULT_MAX_BYTES };
