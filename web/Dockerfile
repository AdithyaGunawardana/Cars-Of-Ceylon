# Multi-stage build. Targets:
#   dev   - used by docker-compose (source is bind-mounted, runs `next dev`).
#   prod  - production image (`docker build --target prod web`): Next.js standalone server, runs as a non-root user,
#           applies `prisma migrate deploy` on start and ships the storage cleanup job as plain JS.
# `docker build web` with no --target builds the last stage (prod).

# ---- dev ----
FROM node:26-alpine AS dev

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .

EXPOSE 3000

CMD ["sh", "-c", "npm run prisma:generate && npm run dev -- -H 0.0.0.0 -p 3000"]

# ---- production dependencies only (includes the prisma CLI, which is a runtime dependency) ----
FROM node:26-alpine AS prod-deps

WORKDIR /app

COPY package.json package-lock.json ./
# Install scripts must run: @prisma/engines downloads the schema engine that `prisma migrate deploy` needs.
RUN npm ci --omit=dev

# ---- build ----
FROM node:26-alpine AS build

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .

ENV NEXT_TELEMETRY_DISABLED=1
# `npm run build` runs `prisma generate` first (prebuild), then `next build` (standalone output).
# No secrets are needed at build time; all configuration is read from the environment at run time.
RUN npm run build && npm run build:storage-cleanup

# ---- prod ----
FROM node:26-alpine AS prod

WORKDIR /app

ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0

# Production node_modules (prisma CLI for `migrate deploy`), then the generated Prisma client on top of them.
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=build /app/node_modules/.prisma ./node_modules/.prisma
# Standalone server (merges its traced node_modules into the same tree), static assets and public files.
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
# Prisma schema, migrations and config for `prisma migrate deploy`.
COPY --from=build /app/prisma ./prisma
COPY --from=build /app/prisma.config.ts ./prisma.config.ts
# Storage cleanup job, bundled to a single JS file at build time (no tsx / dev dependencies needed).
COPY --from=build /app/dist/storage-cleanup.cjs ./scripts/storage-cleanup.cjs

USER node

EXPOSE 3000

# Probes GET /api/health (200 only when the database answers). start-period covers `prisma migrate deploy` on boot.
# Uses node itself, so the image needs no curl/wget.
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]

# Run the cleanup job in the same image:
#   docker run --rm --env-file .env <image> node scripts/storage-cleanup.cjs [--apply]
CMD ["sh", "-c", "node_modules/.bin/prisma migrate deploy && exec node server.js"]
