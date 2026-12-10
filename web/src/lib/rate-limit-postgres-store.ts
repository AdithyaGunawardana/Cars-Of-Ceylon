import type { PrismaClient } from "@prisma/client";
import { logger } from "@/lib/logger";
import { prisma as defaultPrisma } from "@/lib/prisma";
import type { RateLimitHit, RateLimitStore } from "@/lib/rate-limit-store";

// Shared store backed by the app's own Postgres database (table "RateLimitBucket"), so every server instance
// draws from the same counters. Select it with RATE_LIMIT_STORE=postgres.
//
// Windows are timed with the calling instance's clock (epoch ms in a BIGINT column), so instances should keep their
// clocks in sync (NTP); a skew of a few hundred ms only shifts a window edge.

// How often one instance deletes expired rows while serving hits.
const PURGE_INTERVAL_MS = 60_000;

type HitRow = { count: number; resetAt: bigint | number | string };

export class PostgresRateLimitStore implements RateLimitStore {
  private lastPurge = 0;

  constructor(private readonly db: PrismaClient = defaultPrisma) {}

  async hit(key: string, windowMs: number, now: number): Promise<RateLimitHit> {
    // One atomic upsert: a dead window restarts at 1, a live one increments. Concurrent instances serialise on the
    // row lock, so no increment is lost.
    const rows = await this.db.$queryRaw<HitRow[]>`
      INSERT INTO "RateLimitBucket" ("key", "count", "resetAt")
      VALUES (${key}, 1, ${now + windowMs}::bigint)
      ON CONFLICT ("key") DO UPDATE SET
        "count" = CASE WHEN "RateLimitBucket"."resetAt" <= ${now}::bigint THEN 1 ELSE "RateLimitBucket"."count" + 1 END,
        "resetAt" = CASE WHEN "RateLimitBucket"."resetAt" <= ${now}::bigint THEN ${now + windowMs}::bigint ELSE "RateLimitBucket"."resetAt" END
      RETURNING "count", "resetAt"
    `;
    const row = rows[0];
    if (!row) throw new Error("Rate limit upsert returned no row");

    this.maybePurge(now);
    return { count: Number(row.count), resetAt: Number(row.resetAt) };
  }

  async reset(): Promise<void> {
    await this.db.$executeRaw`DELETE FROM "RateLimitBucket"`;
    this.lastPurge = 0;
  }

  async purgeExpired(now: number): Promise<number> {
    return Number(await this.db.$executeRaw`DELETE FROM "RateLimitBucket" WHERE "resetAt" <= ${now}::bigint`);
  }

  async deleteByPrefix(prefix: string): Promise<number> {
    // Escape LIKE wildcards (and the escape character itself) so the prefix matches literally; emails often contain "_".
    const pattern = `${prefix.replace(/[\\%_]/g, "\\$&")}%`;
    return Number(await this.db.$executeRaw`DELETE FROM "RateLimitBucket" WHERE "key" LIKE ${pattern} ESCAPE '\\'`);
  }

  // Cleanup on write: expired rows are removed in the background at most once per interval per instance.
  private maybePurge(now: number) {
    if (now - this.lastPurge <= PURGE_INTERVAL_MS) return;
    this.lastPurge = now;
    this.purgeExpired(now).catch((error) => logger.error("Rate limit purge failed", { error }));
  }
}
