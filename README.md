# Zip file store

Store one zip on this server. Download it from anywhere with curl (curl will ask for the password).

Uploads accept **zip files only**, up to **100 MB**. A new upload replaces the previous file.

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

Uploads are held in memory before being written to disk, so give the Railway service enough RAM for a 100 MB upload (prefer at least **512 MB**).
