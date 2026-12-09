# Media files (local directory + static URL)

Early-stage object storage is a **host directory**, not MinIO/AIStor.

## Layout

```text
{OBJECT_STORAGE_DATA_DIR}/
  dataluminary-media/...
  blockyedu-media/...
  vistaremote-recordings/...
  vistacast-recordings/...
  luminary-media/...
  backup-staging/...
  efh-media/...          # optional
  efh-images/...         # optional
```

Public URL for ordinary files:

```text
{OBJECT_STORAGE_PUBLIC_ENDPOINT}/{bucket}/{key}
```

VOD / private recordings continue through [media-gateway](../../spec/media-gateway.md) signed playback. Point `MEDIA_ORIGIN_DIR` at the same tree (or a bucket subdirectory).

## Lab

```bash
# Shared with DataTalk
cd ../DataLuminary/DataTalk && pnpm object-storage:init && pnpm object-storage:serve
```

Or serve with Caddy (see `Caddyfile.example`) / nginx / APISIX `alias` on `OBJECT_STORAGE_DATA_DIR`.

## Later → S3

1. Sync `{DATA_DIR}/{bucket}/` into the cloud bucket (same key prefix).
2. Change only `OBJECT_STORAGE_PUBLIC_ENDPOINT` (or put a CDN in front).
3. Product object keys stay unchanged.

## Disk watermarks

```bash
node scripts/media-files-status.mjs --data-path /var/lib/luminary/object-storage
```

~120 GiB hard budget; 70 / 80 / 90% watermarks (see ADR D-STOR-3').
