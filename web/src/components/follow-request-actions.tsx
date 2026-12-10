"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { primaryButtonClass, readApiError, secondaryButtonClass } from "@/lib/client-utils";
import { followErrorMessage, followRequestActionRequest } from "@/lib/follow-ui";

export function FollowRequestActions({ followerId, name }: { followerId: string; name: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState<"accept" | "decline" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function act(action: "accept" | "decline") {
    setBusy(action);
    setError(null);
    try {
      const { url, init } = followRequestActionRequest(followerId, action);
      const response = await fetch(url, init);
      if (!response.ok) {
        const apiMessage = response.status === 429 ? null : await readApiError(response, "");
        setError(followErrorMessage(response.status, apiMessage, response.headers.get("Retry-After")));
        // The request may already be gone (404): refresh so the list catches up.
        if (response.status === 404) router.refresh();
        return;
      }
      router.refresh();
    } catch {
      setError(followErrorMessage(0));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="grid justify-items-start gap-2 sm:justify-items-end">
      <div className="flex gap-2">
        <button type="button" onClick={() => act("accept")} disabled={busy !== null} aria-label={`Accept ${name}`} className={primaryButtonClass}>
          {busy === "accept" ? "Accepting..." : "Accept"}
        </button>
        <button type="button" onClick={() => act("decline")} disabled={busy !== null} aria-label={`Decline ${name}`} className={secondaryButtonClass}>
          {busy === "decline" ? "Declining..." : "Decline"}
        </button>
      </div>
      {error ? (
        <p role="alert" className="text-xs text-tertiary">
          {error}
        </p>
      ) : null}
    </div>
  );
}
