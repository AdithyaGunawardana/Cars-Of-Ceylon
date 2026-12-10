"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { followErrorMessage, followView, statusFromFollowResponse, type FollowStatus } from "@/lib/follow-ui";
import { primaryButtonClass, readApiError, secondaryButtonClass } from "@/lib/client-utils";

type Props = {
  userId: string;
  signedIn: boolean;
  isSelf: boolean;
  initialStatus: FollowStatus;
};

export function FollowButton({ userId, signedIn, isSelf, initialStatus }: Props) {
  const router = useRouter();
  const [status, setStatus] = useState<FollowStatus>(initialStatus);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const view = followView(status);

  async function toggleFollow() {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`/api/users/${userId}/follow`, { method: view.method });
      if (!response.ok) {
        const apiMessage = response.status === 429 ? null : await readApiError(response, "");
        setError(followErrorMessage(response.status, apiMessage, response.headers.get("Retry-After")));
        return;
      }
      setStatus(statusFromFollowResponse(await response.json().catch(() => null)));
      // Re-render the server page: counts change, and a locked profile opens (or closes) for this viewer.
      router.refresh();
    } catch {
      setError(followErrorMessage(0));
    } finally {
      setLoading(false);
    }
  }

  if (!signedIn) {
    return (
      <Link href={`/login?callbackUrl=/users/${userId}`} className="rounded-full bg-primary px-4 py-2 text-sm font-semibold text-surface hover:bg-primary-container">
        Sign in to follow
      </Link>
    );
  }

  if (isSelf) {
    return <span className="rounded-full bg-surface-low px-4 py-2 text-sm text-on-surface-variant ring-1 ring-outline-variant/70">This is your profile</span>;
  }

  return (
    <div className="grid justify-items-start gap-2 sm:justify-items-end">
      <button
        type="button"
        onClick={toggleFollow}
        disabled={loading}
        aria-pressed={view.pressed}
        className={view.tone === "primary" ? primaryButtonClass : secondaryButtonClass}
      >
        {loading ? "Updating..." : view.label}
      </button>
      {error ? (
        <p role="alert" className="max-w-xs text-xs text-tertiary">
          {error}
        </p>
      ) : null}
    </div>
  );
}
