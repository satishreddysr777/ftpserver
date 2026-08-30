# Zip File Store Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a Node.js Express app that stores one zip on disk, accepts upload via a web page or curl, and downloads via `curl -u user` (password prompt), ready to deploy on Railway.

**Architecture:** `createApp({ token, dataDir, maxBytes })` returns an Express app that tests can import without listening. `src/server.js` checks `AUTH_TOKEN`, then listens. Files live at `$DATA_DIR/latest.zip`. Basic Auth protects only `/upload` and `/latest.zip`.

**Tech Stack:** Node.js 20+, Express 4, multer, Node built-in `node:test` + supertest.

## Global Constraints

- Single file only: always named `latest.zip` at `$DATA_DIR/latest.zip` (default `DATA_DIR=/data`)
- HTTP Basic Auth password must equal `AUTH_TOKEN`; username is ignored
- `WWW-Authenticate: Basic realm="zip-store"` on every 401
- Do not accept `?token=` query parameters
- Do not log the password or the `Authorization` header
- Zip required: filename ends with `.zip` (case-insensitive) AND first two bytes are `PK`
- Max upload 100 MB; over that → 413 `{ "error": "file too large" }`
- Atomic replace: write temp file in `dataDir`, then rename
- If `AUTH_TOKEN` is unset, process exits and does not listen
- `GET /health` → 200 `ok` with no auth
- Listen on `process.env.PORT`

---

## File structure

| File | Responsibility |
|---|---|
| `package.json` | Dependencies and scripts (`start`, `test`) |
| `.gitignore` | `node_modules`, local data dir |
| `src/auth.js` | Parse Basic Auth; Express middleware |
| `src/store.js` | Exists / save / stream `latest.zip` |
| `src/app.js` | `createApp(options)` — all HTTP routes |
| `src/server.js` | Env check, mkdir, listen |
| `public/index.html` | Upload page (password, drag-and-drop) |
| `test/app.test.js` | HTTP tests from the spec |
| `test/server.test.js` | AUTH_TOKEN missing → exit |
| `README.md` | Curl commands and Railway steps |
| `railway.toml` | Health check path |

---

### Task 1: App factory and health check

**Files:**
- Create: `package.json`
- Create: `.gitignore`
- Create: `src/app.js`
- Create: `test/app.test.js`

**Interfaces:**
- Consumes: nothing
- Produces: `createApp({ token, dataDir, maxBytes })` → Express application. `token` is a string, `dataDir` is a string path, `maxBytes` is a number defaulting to `104857600`.

- [ ] **Step 1: Write the failing test**

```javascript
// test/app.test.js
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm init -y && npm install express multer && npm install -D supertest` then `node --test test/app.test.js`

Expected: FAIL — `Cannot find module '../src/app'`

- [ ] **Step 3: Write package.json scripts, gitignore, and minimal app**

`package.json` scripts:

```json
{
  "name": "zip-file-store",
  "version": "1.0.0",
  "private": true,
  "main": "src/server.js",
  "scripts": {
    "start": "node src/server.js",
    "test": "node --test test/*.test.js"
  },
  "engines": {
    "node": ">=20"
  }
}
```

`.gitignore`:

```
node_modules
data
```

`src/app.js`:

```javascript
const express = require("express");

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

  return app;
}

module.exports = { createApp, DEFAULT_MAX_BYTES };
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test`

Expected: PASS — `GET /health succeeds without auth`

- [ ] **Step 5: Commit**

```bash
git add package.json package-lock.json .gitignore src/app.js test/app.test.js
git commit -m "feat: add Express app factory and health check"
```

---

### Task 2: Basic Auth on download

**Files:**
- Create: `src/auth.js`
- Modify: `src/app.js`
- Modify: `test/app.test.js`

**Interfaces:**
- Consumes: `createApp({ token, dataDir, maxBytes })`
- Produces: `requireBasicAuth(token)` Express middleware. On success calls `next()`. On failure sends `401` with header `WWW-Authenticate: Basic realm="zip-store"` and body `{ "error": "unauthorized" }`. Reads password from `Authorization: Basic ...` only.

- [ ] **Step 1: Write the failing tests**

Add to `test/app.test.js`:

```javascript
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
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`

Expected: FAIL — 404 instead of 401 (route missing)

- [ ] **Step 3: Implement auth middleware and protect GET /latest.zip**

`src/auth.js`:

```javascript
function parseBasicAuth(header) {
  if (!header || !header.startsWith("Basic ")) {
    return null;
  }
  const encoded = header.slice(6).trim();
  let decoded;
  try {
    decoded = Buffer.from(encoded, "base64").toString("utf8");
  } catch {
    return null;
  }
  const colon = decoded.indexOf(":");
  if (colon === -1) {
    return null;
  }
  return {
    username: decoded.slice(0, colon),
    password: decoded.slice(colon + 1),
  };
}

function requireBasicAuth(token) {
  return function basicAuth(req, res, next) {
    const creds = parseBasicAuth(req.headers.authorization);
    if (!creds || creds.password !== token) {
      res.set("WWW-Authenticate", 'Basic realm="zip-store"');
      return res.status(401).json({ error: "unauthorized" });
    }
    next();
  };
}

module.exports = { parseBasicAuth, requireBasicAuth };
```

In `src/app.js`, require `src/auth.js` and register:

```javascript
const { requireBasicAuth } = require("./auth");

// inside createApp, after /health:
app.get("/latest.zip", requireBasicAuth(token), (req, res) => {
  res.status(404).json({ error: "no file yet" });
});
```

Do not log `req.headers.authorization`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`

Expected: PASS — health + both 401 cases

- [ ] **Step 5: Commit**

```bash
git add src/auth.js src/app.js test/app.test.js
git commit -m "feat: require Basic Auth for zip download"
```

---

### Task 3: File store and empty download

**Files:**
- Create: `src/store.js`
- Modify: `src/app.js`
- Modify: `test/app.test.js`

**Interfaces:**
- Consumes: `createApp`, `requireBasicAuth(token)`
- Produces: `createStore(dataDir)` returns `{ hasFile(), filePath(), saveZip(buffer), createReadStream() }`. `hasFile()` → boolean. `filePath()` → `${dataDir}/latest.zip`. `saveZip(buffer)` writes `${dataDir}/latest.zip.tmp` then `renameSync` to `latest.zip`. `createReadStream()` → `fs.createReadStream(filePath())`.

- [ ] **Step 1: Write the failing test**

```javascript
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

function makeApp() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "zip-store-"));
  return createApp({ token: "secret", dataDir });
}

test("GET /latest.zip with correct password and no file returns 404", async () => {
  const res = await request(makeApp())
    .get("/latest.zip")
    .auth("user", "secret");
  assert.equal(res.status, 404);
  assert.deepEqual(res.body, { error: "no file yet" });
});
```

Remove the old `app()` helper that used a fixed `/tmp` path, or keep both; all later tests must use a fresh `mkdtempSync` directory so they do not share files.

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test`

Expected: FAIL if the 404 route is not wired through the store, OR PASS if Task 2 already hard-coded 404. If it already passes, still add `src/store.js` and switch the route to use `hasFile()` so later upload/download work. If you skip the store here, Task 4 will fail.

- [ ] **Step 3: Implement store and use it in GET /latest.zip**

`src/store.js`:

```javascript
const fs = require("node:fs");
const path = require("node:path");

function createStore(dataDir) {
  fs.mkdirSync(dataDir, { recursive: true });
  const filePath = () => path.join(dataDir, "latest.zip");
  const tempPath = () => path.join(dataDir, "latest.zip.tmp");

  return {
    filePath,
    hasFile() {
      return fs.existsSync(filePath());
    },
    saveZip(buffer) {
      fs.writeFileSync(tempPath(), buffer);
      fs.renameSync(tempPath(), filePath());
    },
    createReadStream() {
      return fs.createReadStream(filePath());
    },
  };
}

module.exports = { createStore };
```

In `createApp`, after locals:

```javascript
const { createStore } = require("./store");
const store = createStore(dataDir);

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
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`

Expected: PASS — 404 when the temp data dir is empty

- [ ] **Step 5: Commit**

```bash
git add src/store.js src/app.js test/app.test.js
git commit -m "feat: stream latest.zip from disk store"
```

---

### Task 4: Upload, replace, and zip validation

**Files:**
- Modify: `src/app.js`
- Modify: `test/app.test.js`

**Interfaces:**
- Consumes: `createStore(dataDir).saveZip(buffer)`, `requireBasicAuth(token)`, multer field name `file`
- Produces: `POST /upload` — Basic Auth required. Success `200` `{ "ok": true, "size": <bytes> }`. Not a zip → `400` `{ "error": "only .zip files allowed" }`. Over `maxBytes` → `413` `{ "error": "file too large" }`. Missing file field → `400` `{ "error": "only .zip files allowed" }`.

- [ ] **Step 1: Write the failing tests**

Add a helper that builds two different zip buffers (must start with `PK` and have different contents):

```javascript
function zipBuffer(marker) {
  return Buffer.concat([Buffer.from("PK"), Buffer.from(marker)]);
}

test("POST /upload then GET /latest.zip returns the same bytes", async () => {
  const a = makeApp();
  const body = zipBuffer("one");
  const up = await request(a)
    .post("/upload")
    .auth("user", "secret")
    .attach("file", body, "backup.zip");
  assert.equal(up.status, 200);
  assert.deepEqual(up.body, { ok: true, size: body.length });

  const down = await request(a)
    .get("/latest.zip")
    .auth("anyone", "secret");
  assert.equal(down.status, 200);
  assert.equal(down.headers["content-type"], "application/zip");
  assert.match(down.headers["content-disposition"], /latest\.zip/);
  assert.deepEqual(down.body, body);
});

test("second upload replaces the first", async () => {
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
  const down = await request(a).get("/latest.zip").auth("user", "secret");
  assert.deepEqual(down.body, second);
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
```

For binary download assertions, tell supertest to treat the response as a buffer:

```javascript
const down = await request(a)
  .get("/latest.zip")
  .auth("anyone", "secret")
  .buffer(true)
  .parse((res, callback) => {
    const chunks = [];
    res.on("data", (c) => chunks.push(c));
    res.on("end", () => callback(null, Buffer.concat(chunks)));
  });
assert.deepEqual(down.body, body);
```

Use that parse helper for both download tests so `res.body` is a Buffer, not a parsed object.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`

Expected: FAIL — `POST /upload` 404 (route missing)

- [ ] **Step 3: Implement POST /upload**

In `src/app.js`:

```javascript
const multer = require("multer");

function isZip(file) {
  if (!file || !file.originalname) return false;
  if (!file.originalname.toLowerCase().endsWith(".zip")) return false;
  if (!file.buffer || file.buffer.length < 2) return false;
  return file.buffer[0] === 0x50 && file.buffer[1] === 0x4b;
}

// inside createApp:
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maxBytes },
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
    store.saveZip(req.file.buffer);
    res.status(200).json({ ok: true, size: req.file.buffer.length });
  }
);
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`

Expected: PASS — all upload/download/validation tests

- [ ] **Step 5: Commit**

```bash
git add src/app.js test/app.test.js
git commit -m "feat: upload zip, replace atomically, reject non-zip"
```

---

### Task 5: Public upload page

**Files:**
- Create: `public/index.html`
- Modify: `src/app.js`
- Modify: `test/app.test.js`

**Interfaces:**
- Consumes: `store.hasFile()`, Express `express.static` is not required if `/` is sent as a file
- Produces: `GET /` — no auth, `200` HTML. Page includes a password field (`id="password"`), file input accept `.zip`, drag-and-drop, upload via `POST /upload` with `Authorization: Basic` and `FormData` field `file`. Download button fetches `GET /latest.zip` with the same header and saves a blob as `latest.zip`. If `store.hasFile()` is true, the HTML includes the text `file stored`.

- [ ] **Step 1: Write the failing tests**

```javascript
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
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`

Expected: FAIL — `GET /` 404

- [ ] **Step 3: Add public/index.html and GET /**

`public/index.html` — single page, inline CSS/JS, no external CDNs:

- `<input type="password" id="password">`
- `<input type="file" id="file" accept=".zip,application/zip">`
- Drop zone that sets the file input
- Upload button: `fetch("/upload", { method: "POST", headers: { Authorization: "Basic " + btoa("user:" + password) }, body: formData })` where `formData` has `file`
- Status element for success/error JSON
- Download button: `fetch("/latest.zip", { headers: { Authorization: "Basic " + btoa("user:" + password) } })` then `blob()` and a temporary `<a download="latest.zip">`
- Server injects or the route replaces a placeholder `<!--STATUS-->` with `file stored` or empty

In `src/app.js`:

```javascript
const path = require("node:path");
const fs = require("node:fs");

app.get("/", (req, res) => {
  const template = fs.readFileSync(
    path.join(__dirname, "..", "public", "index.html"),
    "utf8"
  );
  const status = store.hasFile() ? "file stored" : "";
  res
    .status(200)
    .type("html")
    .send(template.replace("<!--STATUS-->", status));
});
```

In `public/index.html` include `<!--STATUS-->` inside a visible element.

Page must not embed `AUTH_TOKEN` or the word `secret`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`

Expected: PASS — public HTML tests plus all previous tests

- [ ] **Step 5: Commit**

```bash
git add public/index.html src/app.js test/app.test.js
git commit -m "feat: add password upload page"
```

---

### Task 6: Process entry, Railway config, README

**Files:**
- Create: `src/server.js`
- Create: `test/server.test.js`
- Create: `railway.toml`
- Create: `README.md`

**Interfaces:**
- Consumes: `createApp({ token, dataDir, maxBytes })`
- Produces: `startServer(env, { createApp, listen })` used by tests. If `env.AUTH_TOKEN` is missing or empty, logs `AUTH_TOKEN is required` to stderr and returns `{ ok: false, exitCode: 1 }` without listening. If set, creates the app with `token: env.AUTH_TOKEN` and `dataDir: env.DATA_DIR || "/data"`, listens on `Number(env.PORT) || 3000`, returns `{ ok: true, exitCode: 0 }`.

- [ ] **Step 1: Write the failing test**

```javascript
// test/server.test.js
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test test/server.test.js`

Expected: FAIL — `Cannot find module '../src/server'`

- [ ] **Step 3: Implement server.js, railway.toml, README**

`src/server.js`:

```javascript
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
```

`railway.toml`:

```toml
[deploy]
healthcheckPath = "/health"
```

`README.md` must include:

```markdown
# Zip file store

Store one zip on this server. Download it from anywhere with curl (curl will ask for the password).

## Commands

Upload:

```bash
curl -u user -F "file=@backup.zip" https://YOUR-APP.up.railway.app/upload
```

Download:

```bash
curl -u user -o latest.zip https://YOUR-APP.up.railway.app/latest.zip
```

Username can be `user`. The password is the `AUTH_TOKEN` you set on Railway.

## Run locally

```bash
AUTH_TOKEN=devtoken DATA_DIR=./data PORT=3000 npm start
```

Open http://localhost:3000

## Deploy on Railway

1. Create a new project from this repo.
2. Set variable `AUTH_TOKEN` to a long random secret.
3. Optional: set `DATA_DIR=/data`.
4. Add a volume mounted at `/data` so the zip survives restarts.
5. Health check path is `/health` (already in `railway.toml`).
6. Use the public HTTPS URL in the curl commands above.
```

Close the markdown code fences correctly in the real README (the inner bash blocks are examples for the user).

- [ ] **Step 4: Run all tests**

Run: `npm test`

Expected: PASS — including `missing AUTH_TOKEN does not listen`

- [ ] **Step 5: Commit**

```bash
git add src/server.js test/server.test.js railway.toml README.md
git commit -m "feat: add server entry, Railway config, and README"
```

---

## Spec coverage

| Spec requirement | Task |
|---|---|
| Node Express app | 1 |
| `GET /health` 200 `ok` | 1 |
| Basic Auth, realm `zip-store`, username ignored | 2 |
| No `?token=` | 2 (never implemented) |
| Do not log Authorization | 2 |
| `GET /latest.zip` 401 / 404 / stream zip | 2, 3, 4 |
| `createStore` atomic rename | 3 |
| `POST /upload` replace, size JSON | 4 |
| Reject non-zip name and non-PK bytes | 4 |
| 100 MB / 413 | 4 (`maxBytes` + multer) |
| Public `GET /` with password field, status | 5 |
| `AUTH_TOKEN` required to start | 6 |
| `PORT`, `DATA_DIR` default `/data` | 6 |
| README curl + Railway volume | 6 |
| Tests 1–8 from spec | 1–4 |

## Out of scope (do not implement)

Multiple files, user accounts, FTP/SFTP, non-zip types, files over 100 MB, query-string tokens.
