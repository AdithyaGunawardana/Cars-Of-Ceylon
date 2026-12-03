"use client";

import Link from "next/link";
import { useEffect } from "react";
import { primaryButtonClass, secondaryButtonClass } from "@/lib/client-utils";

// In this Next.js version the recovery callback is `retry` (not `reset`).
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    // Client component (runs in the browser): the server logger is not usable here, so console.error is intentional.
    // Server-side errors are logged by onRequestError in src/instrumentation.ts.
    console.error(error);
  }, [error]);

  return (
    <main className="mx-auto flex w-full max-w-xl flex-col items-start gap-4 px-6 py-24">
      <p className="text-xs uppercase tracking-[0.28em] text-secondary">Something went wrong</p>
      <h1 className="font-serif text-3xl text-primary">We hit a snag loading this page</h1>
      <p className="text-sm text-on-surface-variant">You can try again, or head back to the archive.</p>
      <div className="flex gap-3">
        <button type="button" onClick={() => retry()} className={primaryButtonClass}>
          Try again
        </button>
        <Link href="/vehicles" className={secondaryButtonClass}>
          Browse vehicles
        </Link>
      </div>
    </main>
  );
}
