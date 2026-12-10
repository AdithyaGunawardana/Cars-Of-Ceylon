import type { FollowStatus, Profile, ProfileVisibility } from "./types";

/** Follow state of the caller towards a profile. Old servers send only `isFollowing`. */
export function followStatusOf(relationship: Profile["relationship"]): FollowStatus {
  return relationship.followStatus ?? (relationship.isFollowing ? "ACCEPTED" : "NONE");
}

export function isLocked(profile: Pick<Profile, "locked">): boolean {
  return profile.locked === true;
}

export function isPrivateProfile(visibility: ProfileVisibility | undefined | null): boolean {
  return visibility === "PRIVATE";
}

export type FollowButton = { label: string; accessibilityLabel: string; variant: "primary" | "secondary" };

/** Label and style of the follow button for each state. Pressing it always flips: NONE follows, PENDING and ACCEPTED undo. */
export function followButtonFor(status: FollowStatus): FollowButton {
  switch (status) {
    case "PENDING":
      return { label: "Requested - tap to cancel", accessibilityLabel: "Follow requested. Cancel the request", variant: "secondary" };
    case "ACCEPTED":
      return { label: "Following", accessibilityLabel: "Following. Unfollow this user", variant: "secondary" };
    default:
      return { label: "Follow", accessibilityLabel: "Follow this user", variant: "primary" };
  }
}

/** Status after a follow/unfollow response (DELETE answers status null). Old servers send only `following`. */
export function statusFromMutation(result: { following?: boolean; status?: "PENDING" | "ACCEPTED" | null } | undefined | null): FollowStatus {
  if (result?.status) return result.status;
  if (result?.status === undefined && result?.following) return "ACCEPTED";
  return "NONE";
}
