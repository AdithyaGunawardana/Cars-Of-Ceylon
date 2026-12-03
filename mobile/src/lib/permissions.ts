import type { UserRole } from "./types";

// UI hints only: the API re-checks ownership and role on every write.

export function isModeratorRole(role: UserRole | undefined | null): boolean {
  return role === "MODERATOR" || role === "ADMIN";
}

export type VehiclePermissions = {
  isOwner: boolean;
  isModerator: boolean;
  /** Owner or moderator/admin: shows edit/delete controls. */
  canManage: boolean;
  /** Everyone except the owner sees the report form. */
  canReport: boolean;
};

export function vehiclePermissions(viewer: { id: string; role?: UserRole } | undefined | null, ownerId: string): VehiclePermissions {
  const isModerator = isModeratorRole(viewer?.role);
  const isOwner = viewer?.id === ownerId;
  return { isOwner, isModerator, canManage: isOwner || isModerator, canReport: !isOwner };
}
