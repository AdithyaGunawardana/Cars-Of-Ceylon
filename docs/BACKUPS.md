# Database backups

Scripts live in `web/scripts/` (plain Node, no tsx, so they also run in the production image).

```
npm run db:backup  -- [--url <url>] [--dir <dir>] [--docker <container>]
npm run db:restore -- <file> [--url <url>] [--force] [--docker <container>]
```

- URL defaults to `DATABASE_URL`. Output defaults to `web/backups/` (git-ignored). Files are named
  `<db>-YYYYMMDD-HHMMSSZ.dump` (UTC, `pg_dump -Fc`).
- Restore refuses a database that already has tables unless `--force` (then `--clean --if-exists`).
- The password is passed via `PGPASSWORD`, never on the command line, and is redacted from errors and logs.
- `--url` with an embedded password prints a warning (password never shown); prefer `DATABASE_URL` in the environment.
- Dump files are created owner-only (mode 0600) on Linux/macOS. Windows ignores POSIX modes, so rely on the folder's
  NTFS permissions there; the mode itself is unit-tested only on POSIX.
- Restore reads the dump's source database name (`pg_restore --list`, `; dbname:` header) and refuses when it differs
  from the target, printing both names, unless `--allow-db-mismatch` is given (needed for the restore drill below).
- `pg_dump`/`pg_restore`/`psql` must be on PATH, or use `--docker coc_db` to run them inside the Postgres container
  (the dump is streamed to/from the host file).

## Daily backups on a VPS

Cron (as the deploy user), 02:30 daily, keep 14 days:

```
30 2 * * * cd /srv/coc/web && node scripts/db-backup.mjs --dir /var/backups/coc >> /var/log/coc-backup.log 2>&1
45 2 * * * find /var/backups/coc -name '*.dump' -mtime +14 -delete
```

Copy the directory off the host (object storage or another machine); a backup on the same disk is not a backup.
Suggested retention: 14 daily, plus one monthly kept for 6 months.

## Managed Postgres hosts

Enable the provider's automated snapshots / point-in-time recovery and set retention to at least 7 days. Still run
`db:backup` weekly to a separate location so you are not locked to one provider. Restore a snapshot into a new
instance, never over production, then point `DATABASE_URL` at it after verification.

## Restore drill (do quarterly)

1. Create a throwaway database: `createdb coc_restore_check` (or `docker exec coc_db psql -U postgres -c "create database coc_restore_check"`).
2. `npm run db:restore -- <latest.dump> --url postgresql://.../coc_restore_check --allow-db-mismatch`
3. Compare row counts of key tables (`User`, `Listing`, `_prisma_migrations`) with the source.
4. Drop the throwaway database. Never restore into the live database as a drill.

Last verified: 2026-12-03, `cars_of_ceylon_test` dumped via `--docker coc_db`, restored into a throwaway database
(14 tables restored, 8 migration rows matching), refusal without `--force` confirmed, throwaway dropped.
