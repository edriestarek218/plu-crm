# Backup and restore runbook

## What runs

- The background worker (`src/scripts/worker.ts`, including the Compose `whatsapp-worker`) runs `pg_dump --format=custom --no-owner` once a day when no backup has succeeded in the last 24 hours. After a failure it waits an hour before trying again.
- An owner can press **Run backup now** on `/admin/backups`. This queues a run, and the worker starts it within seconds.
- Files are named `plu-<UTC timestamp>.dump` and written to `PLU_BACKUP_DIR` (Compose: volume `plu-backups`, mounted at `/app/storage/backups` in the worker). `plu-*.dump` files older than `PLU_BACKUP_RETENTION_DAYS` (default 14) are deleted after each successful run.
- Each run is a row in `backup_runs`: status, file name, size and error. `/admin/backups` shows the latest 20.
- The dump uses the maintainer `DATABASE_URL`. A `plu_app` dump would be cut short by row-level security.

A backup on the same disk as the database is not a disaster-recovery copy. Copy the volume off the host regularly, for example with a nightly `docker run --rm -v plu-backups:/b -v /mnt/offsite:/o alpine cp -n /b/*.dump /o/`.

## Check a backup is readable

```sh
docker run --rm -v plu-backups:/b postgres:16 pg_restore --list /b/<file>.dump | head
```

## Restore

Restoring replaces data. Get the owner's approval first, and stop writers so nothing changes mid-restore.

1. Stop the app and the worker: `docker compose stop web whatsapp-worker`.
2. Take a fresh safety dump of the current state, even if it is broken:
   `docker exec plu-postgres pg_dump -U plu -d plu --format=custom -f /tmp/pre-restore.dump`
3. Copy the chosen backup into the database container:
   `docker run --rm -v plu-backups:/b -v "$PWD":/o alpine cp /b/<file>.dump /o/` then `docker cp <file>.dump plu-postgres:/tmp/restore.dump`
4. Restore into a new database first and check it:
   ```sh
   docker exec plu-postgres psql -U plu -d postgres -c "CREATE DATABASE plu_restore"
   docker exec plu-postgres pg_restore -U plu -d plu_restore --no-owner /tmp/restore.dump
   docker exec plu-postgres psql -U plu -d plu_restore -c "select count(*) from organizations"
   ```
5. Swap it in. Rename rather than drop, so the old database stays for comparison:
   ```sh
   docker exec plu-postgres psql -U plu -d postgres -c "ALTER DATABASE plu RENAME TO plu_before_restore" -c "ALTER DATABASE plu_restore RENAME TO plu"
   ```
6. Restore role privileges. The dump uses `--no-owner`, so run the app-role script and migrations, which are idempotent: `docker compose run --rm migrate`.
7. Start the app: `docker compose up -d web whatsapp-worker`. Sign in, open a customer and the dashboard, then check `/admin/backups`.
8. When the owner is satisfied, drop `plu_before_restore`.

Uploaded files (`plu-files`) are not in the database dump. Back that volume up separately if files matter.
