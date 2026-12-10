// Pure helpers behind the follow button and the private-account controls (kept free of React so they unit-test).

export type FollowStatus = "NONE" | "PENDING" | "ACCEPTED";

export type FollowView = {
  label: string;
  // aria-pressed: true only while following; a pending request is not pressed.
  pressed: boolean;
  method: "POST" | "DELETE";
  // Tailwind classes using the shared tokens: filled for the primary action, outlined when it undoes something.
  tone: "primary" | "secondary";
};

export function followView(status: FollowStatus): FollowView {
  switch (status) {
    case "ACCEPTED":
      return { label: "Following", pressed: true, method: "DELETE", tone: "secondary" };
    case "PENDING":
      return { label: "Requested - tap to cancel", pressed: false, method: "DELETE", tone: "secondary" };
    default:
      return { label: "Follow", pressed: false, method: "POST", tone: "primary" };
  }
}

// Status after a successful POST/DELETE /api/users/:id/follow (`{ following, status }`; DELETE answers status null).
export function statusFromFollowResponse(payload: { following?: unknown; status?: unknown } | null): FollowStatus {
  if (payload?.status === "ACCEPTED" || payload?.status === "PENDING") return payload.status;
  return "NONE";
}

// Friendly message for a failed follow/unfollow/accept/decline call. `apiMessage` is the server text when there was one.
export function followErrorMessage(status: number, apiMessage?: string | null, retryAfter?: string | null): string {
  if (status === 429) {
    const seconds = Number(retryAfter);
    return Number.isFinite(seconds) && seconds > 0
      ? `Too many requests. Try again in ${Math.ceil(seconds)} seconds.`
      : "Too many requests. Please try again later.";
  }
  if (status === 401) return "Please sign in again to continue.";
  if (status === 404) return apiMessage || "That request no longer exists.";
  return apiMessage || "Something went wrong. Please try again.";
}

export function followRequestActionRequest(followerId: string, action: "accept" | "decline") {
  return {
    url: `/api/account/follow-requests/${encodeURIComponent(followerId)}`,
    init: {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    },
  };
}

export function visibilityPatchBody(isPrivate: boolean) {
  return { profileVisibility: isPrivate ? ("PRIVATE" as const) : ("PUBLIC" as const) };
}

export function visibilitySavedMessage(isPrivate: boolean) {
  return isPrivate ? "Your account is now private." : "Your account is now public. Pending requests were approved.";
}

export function pendingRequestsLabel(count: number) {
  if (count <= 0) return "Follow requests";
  return `Follow requests (${count} pending)`;
}
