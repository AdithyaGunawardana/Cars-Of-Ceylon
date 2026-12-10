import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getAuthSession } from "@/auth";
import { FollowButton } from "@/components/follow-button";
import { BanUserControl } from "@/components/moderation-actions";
import { canBanUser } from "@/lib/authz";
import { prisma } from "@/lib/prisma";
import { publiclyIndexable, truncate } from "@/lib/seo";
import type { FollowStatus } from "@/lib/follow-ui";
import { loadUserProfile } from "@/lib/user-profile";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  // Metadata is anonymous (publiclyIndexable): a private account counts 0 vehicles here, so its vehicles never leak
  // and the page is not indexed.
  const user = await prisma.user.findFirst({
    where: { id, bannedAt: null },
    select: { name: true, profile: true, profileVisibility: true, _count: { select: { vehicles: { where: publiclyIndexable } } } },
  });
  if (!user) return { title: "Member", robots: { index: false } };

  const bio = user.profile && typeof user.profile === "object" ? (user.profile as { bio?: unknown }).bio : null;
  const name = user.name ?? "Member";
  return {
    title: name,
    description: truncate(
      typeof bio === "string" && bio ? bio : `${name} has shared ${user._count.vehicles} vehicle record(s) on Cars of Ceylon.`,
      160,
    ),
    // Profiles without public vehicles add nothing to search results.
    // Private accounts are never indexed (their vehicles are not public); the page itself shows a locked card.
    robots: user.profileVisibility === "PRIVATE" || user._count.vehicles === 0 ? { index: false } : undefined,
  };
}

export default async function UserProfilePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const session = await getAuthSession();
  const profile = await loadUserProfile(id, session?.user?.id, session?.issuedAt);

  if (!profile) {
    notFound();
  }

  // UI gating only: POST /api/moderation/users/:id re-checks permissions from the database.
  const viewerId = session?.user?.id;
  const viewerRole = session?.user?.role;
  const targetRole = "role" in profile.user ? (profile.user.role as "USER" | "MODERATOR" | "ADMIN") : undefined;
  const showBanControl = Boolean(
    viewerId && viewerRole && targetRole && canBanUser({ id: viewerId, role: viewerRole }, { id: profile.user.id, role: targetRole }),
  );
  const bannedAt = "bannedAt" in profile.user ? (profile.user.bannedAt as Date | null) : null;

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-6 py-10 md:px-10">
      <Link href="/vehicles" className="text-sm font-semibold text-secondary hover:text-primary">
        Back to vehicles
      </Link>

      <section className="rounded-[1.5rem] bg-surface-lowest p-6 shadow-[0_20px_50px_rgba(27,28,21,0.06)] ring-1 ring-outline-variant/70">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs uppercase tracking-[0.28em] text-secondary">Community profile</p>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-serif text-3xl text-primary">{profile.user.name ?? "User profile"}</h1>
              {profile.user.profileVisibility === "PRIVATE" ? (
                <span className="rounded-full bg-surface-low px-3 py-1 text-xs text-secondary ring-1 ring-outline-variant/70">Private account</span>
              ) : null}
            </div>
            {profile.user.email ? <p className="mt-2 text-sm text-on-surface-variant">{profile.user.email}</p> : null}
            {profile.user.profile && typeof profile.user.profile === "object" ? (
              <p className="mt-3 text-sm text-primary">
                {(profile.user.profile as { bio?: string }).bio ?? "No bio added yet."}
              </p>
            ) : (
              <p className="mt-3 text-sm text-primary">No bio added yet.</p>
            )}
          </div>
          <FollowButton
            userId={profile.user.id}
            signedIn={Boolean(session?.user?.id)}
            isSelf={profile.relationship.isSelf}
            initialStatus={profile.relationship.followStatus as FollowStatus}
          />
        </div>

        {bannedAt ? (
          <p role="status" className="mt-4 rounded-2xl bg-tertiary-surface px-4 py-2 text-sm text-tertiary ring-1 ring-outline-variant/70">
            This account is suspended.
          </p>
        ) : null}
        {showBanControl ? (
          <div className="mt-4">
            <BanUserControl userId={profile.user.id} banned={Boolean(bannedAt)} />
          </div>
        ) : null}

        <div className="mt-4 flex flex-wrap gap-2 text-xs text-on-surface-variant">
          {profile.locked ? null : (
            <span className="rounded-full bg-surface-low px-3 py-1 ring-1 ring-outline-variant/70">Vehicles: {profile.stats.vehicleCount}</span>
          )}
          <span className="rounded-full bg-surface-low px-3 py-1 ring-1 ring-outline-variant/70">Followers: {profile.stats.followerCount}</span>
          <span className="rounded-full bg-surface-low px-3 py-1 ring-1 ring-outline-variant/70">Following: {profile.stats.followingCount}</span>
        </div>
      </section>

      {profile.locked ? (
        <section className="rounded-[1.5rem] bg-surface-lowest p-6 text-center shadow-[0_20px_50px_rgba(27,28,21,0.06)] ring-1 ring-outline-variant/70">
          <p className="text-sm text-on-surface-variant">
            {profile.relationship.followStatus === "PENDING"
              ? "This account is private. Your follow request is waiting for approval."
              : "This account is private. Follow to see their vehicles."}
          </p>
        </section>
      ) : (
      <section className="rounded-[1.5rem] bg-surface-lowest p-6 shadow-[0_20px_50px_rgba(27,28,21,0.06)] ring-1 ring-outline-variant/70">
        <h2 className="font-serif text-xl text-primary">Vehicles</h2>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {profile.vehicles.length === 0 ? <p className="text-sm text-on-surface-variant">No vehicles available yet.</p> : null}
          {profile.vehicles.map((vehicle) => (
            <article key={vehicle.id} className="rounded-2xl bg-surface-low p-5 ring-1 ring-outline-variant/70">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-serif text-lg text-primary">
                    {vehicle.manufacturer} {vehicle.model}
                  </h3>
                  <p className="mt-1 text-sm text-on-surface-variant">Unique ID: {vehicle.uniqueIdentifier}</p>
                  <p className="text-sm text-on-surface-variant">Plate: {vehicle.licensePlate ?? "Not set"}</p>
                </div>
                <span className="rounded-full bg-surface-lowest px-2 py-1 text-xs text-secondary ring-1 ring-outline-variant/70">
                  {vehicle.visibility}
                </span>
              </div>

              <p className="mt-2 text-xs text-muted">
                Events: {vehicle._count.events} • Photos: {vehicle._count.photos}
              </p>

              <Link href={`/vehicles/${vehicle.id}`} className="mt-4 inline-block text-sm font-semibold text-secondary hover:text-primary">
                View Vehicle
              </Link>
            </article>
          ))}
        </div>
      </section>
      )}
    </main>
  );
}
