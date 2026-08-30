# Zip file store (Railway)

Date: 2026-08-29

## Goal

A small HTTP app that stores **one zip file at a time**. Upload from a web page or `curl`. Download from anywhere with `curl`, which **prompts for a password**. Deploy on Railway.

This is not an FTP server. Railway only exposes one public HTTP port.

## Who it is for

A single operator. One shared secret (`AUTH_TOKEN`) is the password. Username is ignored; only the password is checked.

## Architecture

- Runtime: Node.js HTTP server (Express).
- Storage: one file, always named `latest.zip`, on disk at `$DATA_DIR/latest.zip` (default `/data`).
- Persistence: Railway volume mounted at `/data`. Without a volume, the file is lost on restart.
- Public URL: Railway HTTPS hostname. Listen on `process.env.PORT`.

```
Browser or curl
      |
      v
  Railway HTTPS  -->  Express app
                          |
                          +-- GET  /           upload page
                          +-- POST /upload     replace latest.zip
                          +-- GET  /latest.zip download
                          +-- GET  /health     liveness (no auth)
                          |
                          v
                    /data/latest.zip
```

## Authentication

HTTP Basic Auth on `/upload` and `/latest.zip` only. `GET /` is public so the form can render without a browser login dialog.

- Server sends `WWW-Authenticate: Basic realm="zip-store"` on 401.
- Password must equal `AUTH_TOKEN`. Username may be any string (recommended: `user`).
- `curl -u user` with no password after the colon makes curl prompt: `Enter host password for user 'user':`
- Do **not** accept `?token=` query parameters. The secret must not appear in the URL.

Web page: a password field. The browser sends it as Basic Auth on upload and download (via `Authorization` header from JavaScript, or a standard browser Basic Auth prompt after the first 401). Preferred UX: password field on the page so the user is not dependent on the browser’s native dialog.

If `AUTH_TOKEN` is unset at startup, the process exits with a clear error.

## Interfaces

### `GET /health`

No auth. Response `200` body `ok`. Used by Railway health checks.

### `GET /`

No auth. Returns a small HTML page (no file contents, no secret):

- Password field (used only when the page calls `/upload` or `/latest.zip`)
- Drag-and-drop zone and file picker, `.zip` only
- Upload button
- If `latest.zip` exists: short status (“file stored”) and a download button that sends the password as Basic Auth

### `POST /upload`

Requires Basic Auth. `multipart/form-data` field name `file`.

Rules:

- Replace `/data/latest.zip` atomically (write temp file in `/data`, then rename).
- Reject if the original filename does not end in `.zip` (case-insensitive) **or** the first two bytes are not `PK` (zip magic).
- Max size: 100 MB. Over that: `413`.
- Success: `200` with `{ "ok": true, "size": <bytes> }` for curl; the web page shows success.

### `GET /latest.zip`

Requires Basic Auth.

- If the file exists: `200`, `Content-Type: application/zip`, `Content-Disposition: attachment; filename="latest.zip"`, stream the file.
- If missing: `404` with `{ "error": "no file yet" }`.

## Commands

```bash
# upload (curl prompts for password)
curl -u user -F "file=@backup.zip" https://YOUR-APP.up.railway.app/upload

# download (curl prompts for password)
curl -u user -o latest.zip https://YOUR-APP.up.railway.app/latest.zip
```

Replace `YOUR-APP.up.railway.app` with the Railway public domain.

## Errors

| Situation | Status | Body / behavior |
|---|---|---|
| Missing or wrong password | 401 | `WWW-Authenticate` set; no file bytes |
| Download before any upload | 404 | `{ "error": "no file yet" }` |
| Upload not a zip | 400 | `{ "error": "only .zip files allowed" }` |
| Upload over 100 MB | 413 | `{ "error": "file too large" }` |
| Server missing `AUTH_TOKEN` | process does not start | log error and exit |

Do not log the password or the `Authorization` header.

## Railway deploy

1. Connect this repo; build with Nixpacks (Node) or a Dockerfile that runs `node server.js`.
2. Set variable `AUTH_TOKEN` to a long random secret.
3. Optional: `DATA_DIR=/data`.
4. Attach a volume at `/data`.
5. Health check path: `/health`.

`README.md` will list these steps and the two curl commands.

## Testing

Automated tests (Node, no browser):

1. Health check succeeds without auth.
2. Download without auth → 401.
3. Download with wrong password → 401.
4. Download with correct password and no file → 404.
5. Upload a real zip with correct password → 200; download returns the same bytes.
6. Second upload replaces the first (downloaded bytes match the second zip).
7. Upload a `.txt` → 400.
8. Upload with `.zip` name but non-zip bytes → 400.

Manual: open `/` in a browser, enter password, drop a zip, download; run the two curl commands and confirm the password prompt.

## Out of scope

- Multiple named files or file listing
- User accounts
- FTP / SFTP
- Files other than zip
- Files larger than 100 MB
- Query-string tokens
