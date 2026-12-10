export type UserRole = "USER" | "MODERATOR" | "ADMIN";

export type SessionUser = {
  id: string;
  name?: string | null;
  email?: string | null;
  image?: string | null;
  role?: UserRole;
};

export type AuthSession = {
  user: SessionUser;
};

export type Pagination = { page: number; pageSize: number; total: number; totalPages: number };

export const FUEL_TYPES = ["PETROL", "DIESEL", "HYBRID", "ELECTRIC", "LPG", "OTHER"] as const;
export const TRANSMISSIONS = ["MANUAL", "AUTOMATIC", "OTHER"] as const;
export const BODY_TYPES = ["SEDAN", "HATCHBACK", "SUV", "WAGON", "COUPE", "CONVERTIBLE", "VAN", "PICKUP", "TRUCK", "MOTORCYCLE", "OTHER"] as const;
export const EVENT_TYPES = ["CREATED", "OWNERSHIP_CHANGE", "SERVICE", "ACCIDENT", "MODIFICATION", "INSPECTION", "NOTE"] as const;

export type VehicleAttributes = {
  color?: string;
  fuelType?: (typeof FUEL_TYPES)[number];
  transmission?: (typeof TRANSMISSIONS)[number];
  bodyType?: (typeof BODY_TYPES)[number];
  engineCc?: number;
  odometerKm?: number;
};

export type VehicleSort = "newest" | "oldest" | "year_desc" | "year_asc" | "name" | "relevance";

export type VehicleListItem = {
  id: string;
  uniqueIdentifier: string;
  licensePlate?: string | null;
  manufacturer: string;
  model: string;
  year: number;
  attributes?: VehicleAttributes | null;
  visibility?: "PUBLIC" | "PRIVATE";
  createdBy?: { id: string; name?: string | null };
  _count?: { events: number; photos: number };
};

export type VehicleEvent = {
  id: string;
  type: string;
  title: string;
  details?: string | null;
  occurredAt?: string | null;
  sourceUrl?: string | null;
  hiddenAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
  user?: { id: string; name?: string | null };
};

export type VehiclePhoto = {
  id: string;
  url: string;
  storageKey?: string;
  // Mirrors web response-schemas.ts photo `uploader` (publicUserRefSchema); optional so older servers still parse.
  uploader?: { id: string; name: string | null } | null;
  caption?: string | null;
  hiddenAt?: string | null;
  createdAt?: string;
};

export type VehicleDetail = VehicleListItem & {
  description?: string | null;
  hiddenAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
  createdBy: { id: string; name?: string | null; email?: string | null };
  events: VehicleEvent[];
  photos: VehiclePhoto[];
};

export type Profile = {
  user: {
    id: string;
    name?: string | null;
    email?: string | null;
    image?: string | null;
    profile?: unknown;
    // Additive (private profiles); absent on older servers, which means PUBLIC.
    profileVisibility?: ProfileVisibility;
  };
  stats: {
    vehicleCount: number;
    followerCount: number;
    followingCount: number;
  };
  relationship: {
    isSelf: boolean;
    isFollowing: boolean;
    // Additive; absent on older servers (derive from isFollowing, see follow-state.ts).
    followStatus?: FollowStatus;
  };
  // True when the account is PRIVATE and the caller may not see its vehicles. Absent on older servers (= false).
  locked?: boolean;
  vehicles: VehicleListItem[];
};

export type ProfileVisibility = "PUBLIC" | "PRIVATE";
export type FollowStatus = "NONE" | "PENDING" | "ACCEPTED";

// Mirrors followMutationWireSchema (POST/DELETE /api/users/:id/follow); DELETE answers status null.
export type FollowMutation = { following: boolean; status: "PENDING" | "ACCEPTED" | null };

// Mirrors followRequestListWireSchema (GET /api/account/follow-requests).
export type FollowRequest = { followerId: string; name: string | null; image: string | null; createdAt: string };
export type FollowRequestPage = { items: FollowRequest[]; pagination: Pagination; pendingCount: number };

// Mirrors ownReportWireSchema (web/src/lib/contracts/response-schemas.ts, GET /api/account/reports).
export type OwnReport = {
  id: string;
  vehicleId: string;
  vehicle: { id: string; manufacturer: string; model: string; year: number } | null;
  reason: string;
  status: "PENDING" | "REVIEWING" | "RESOLVED" | "REJECTED";
  createdAt: string;
  moderatedAt: string | null;
};

export type ReportItem = {
  id: string;
  vehicleId?: string;
  moderatedAt?: string | null;
  reason: string;
  status: "PENDING" | "REVIEWING" | "RESOLVED" | "REJECTED";
  vehicle: {
    id: string;
    uniqueIdentifier: string;
    manufacturer: string;
    model: string;
    year: number;
  };
  createdBy?: { id: string; name?: string | null };
  moderatedBy?: { id: string; name?: string | null };
};

export type FeedVehicle = { id: string; manufacturer: string; model: string; year: number };
type FeedBase = { id: string; createdAt: string; actor: { id: string; name: string | null }; vehicle: FeedVehicle };
export type FeedItem =
  | (FeedBase & { kind: "VEHICLE" })
  | (FeedBase & { kind: "EVENT"; title: string; eventType: string })
  | (FeedBase & { kind: "PHOTO"; url: string; caption: string | null });

export type Account = {
  id: string;
  name: string | null;
  email: string;
  image: string | null;
  bio: string | null;
  emailVerified: boolean;
  // Additive; absent on older servers, which means PUBLIC.
  profileVisibility?: ProfileVisibility;
};

export type DeletedVehicle = {
  id: string;
  manufacturer: string;
  model: string;
  year: number;
  uniqueIdentifier: string;
  deletedAt: string;
  restorable: boolean;
  purgeOn: string;
};

export type ModerationLogItem = {
  id: string;
  action: string;
  targetType: string;
  targetId: string;
  reason?: string | null;
  createdAt: string;
  actor: { id: string; name?: string | null };
};

// Mirrors userSearchWireSchema (web/src/lib/contracts/response-schemas.ts, GET /api/users).
// `email` and `banned` are only present for moderators/admins.
export type UserSearchItem = {
  id: string;
  name: string | null;
  image: string | null;
  bio: string | null;
  vehicleCount: number;
  followerCount: number;
  email?: string;
  banned?: true;
};
