import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getRateLimitBreakerStatus } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

// Liveness/readiness probe: public, no secrets, never cached.
export async function GET() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    // An open rate-limit breaker is reported but never fails the probe (requests fall back to memory counters).
    const { store, breaker } = getRateLimitBreakerStatus();
    return NextResponse.json(
      { status: "ok", rateLimit: { store, breaker, degraded: breaker === "open" } },
      { headers: NO_STORE },
    );
  } catch {
    return NextResponse.json({ status: "unavailable" }, { status: 503, headers: NO_STORE });
  }
}
