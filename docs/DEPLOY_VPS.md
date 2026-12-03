# Deploying to a VPS

Host-neutral runbook for any Linux VPS with Docker and the Compose plugin. Files: `docker-compose.prod.yml` (web + Postgres) and
`.env.production.example`. Photos are stored in an external S3-compatible bucket (S3 / R2), so there is no object-storage container.
This kit is drafted but has not been deployed anywhere yet.

Database backups: `docs/BACKUPS.md` and the `web/scripts/db-backup.mjs` script live on the unmerged branch `feat/db-backup-scripts`
(task T14). The `pg_dump` cron below works without them; prefer that script once it is merged.

## 1. First deploy

```sh
git clone <repo-url> cars-of-ceylon && cd cars-of-ceylon
cp .env.production.example .env.production
chmod 600 .env.production        # then edit: every placeholder, AUTH_URL, bucket keys, strong passwords
docker compose --env-file .env.production -f docker-compose.prod.yml config --quiet   # validates the file
docker compose --env-file .env.production -f docker-compose.prod.yml up -d --build
docker compose --env-file .env.production -f docker-compose.prod.yml ps               # web should become "healthy"
```

- **Migrations**: the web image runs `prisma migrate deploy` on every start, so the first `up` creates the schema. To run it by hand:
  `docker compose ... exec web node_modules/.bin/prisma migrate deploy`.
- **Seed the admin** (once): the prod image has no `tsx`, so run the seed from the dev stage of the same Dockerfile against the prod database:
  ```sh
  docker build --target dev -t coc-web-seed web
  docker run --rm --network cars-of-ceylon-prod_default --env-file .env.production \
    -e DATABASE_URL="postgresql://<POSTGRES_USER>:<POSTGRES_PASSWORD>@db:5432/<POSTGRES_DB>?schema=public" \
    coc-web-seed npx prisma db seed
  ```
  It uses `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`. Change the password after first login.
- **Bucket CORS** (S3/R2): run `npm run storage:cors` once from a checkout with the bucket variables set.

## 2. TLS via a reverse proxy

The web container listens on `127.0.0.1:3000` only. Terminate TLS on the host with a proxy and point DNS at the VPS.
Caddy (automatic certificates), `/etc/caddy/Caddyfile`:

```
example.com {
    reverse_proxy 127.0.0.1:3000
}
```

nginx + certbot works equally well (`proxy_pass http://127.0.0.1:3000;`, `certbot --nginx -d example.com`). Open only ports 80/443
(and SSH) in the firewall; Postgres is not published at all. `AUTH_URL` must be the public https URL.

## 3. Scheduled jobs (host crontab)

Replace `/srv/cars-of-ceylon` with the checkout path. Cron does not expand variables across lines in every implementation, so
write the compose command out in full (or put these in a small script).

```cron
# Daily 03:15: storage cleanup. Run once without --apply (dry run) and read the output before enabling --apply.
15 3 * * * cd /srv/cars-of-ceylon && docker compose --env-file .env.production -f docker-compose.prod.yml run --rm --no-deps web node scripts/storage-cleanup.cjs --apply >> /var/log/coc-cleanup.log 2>&1

# Daily 02:30: Postgres dump (custom format).
30 2 * * * cd /srv/cars-of-ceylon && docker compose --env-file .env.production -f docker-compose.prod.yml exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -Fc "$POSTGRES_DB"' > /var/backups/coc/coc-$(date +\%F).dump
```

Optional, needs branch `feat/db-backup-scripts` (`web/package.json:18`, `web/scripts/db-backup.mjs`, `docs/BACKUPS.md:6`): the same dump via
`npm run db:backup -- --dir /var/backups/coc --docker <db container>`, run from a `web/` checkout with Node on the host (the
production image does not ship it). Until that branch merges, keep the `pg_dump` line above.

New variables (each also in `.env.production.example`; they are inert until the named branch is merged): `RATE_LIMIT_STORE=postgres`
(`refactor/rate-limit-store`), `LOG_LEVEL` and the `reportError` seam in `web/src/lib/logger.ts`, a place to forward errors to a
tracking service (`feat/structured-logging`), `UPLOAD_S3_READ_MODE=signed` (`feat/signed-read-urls`). `feat/csp-storage-origins`
adds no variables; it reuses the `UPLOAD_S3_*` origins.

Create `/var/backups/coc` first. Add retention (for example a weekly job that prunes dumps older than 14 days) and copy dumps off
the VPS (rsync / object storage): a backup on the same disk is not a backup. Restore test:
`pg_restore -U <user> -d <db> --clean < coc-YYYY-MM-DD.dump` into a scratch database.

## 4. Updates

```sh
cd /srv/cars-of-ceylon && git pull
docker compose --env-file .env.production -f docker-compose.prod.yml up -d --build   # rebuilds web; migrations run on start
docker compose --env-file .env.production -f docker-compose.prod.yml ps              # wait for "healthy"
```

Take a database dump before an update that adds migrations. Rollback: check out the previous commit and run `up -d --build` again
(migrations are forward-only, so restore the dump if a migration must be undone).
