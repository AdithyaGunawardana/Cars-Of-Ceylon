import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getAuthSession } from "@/auth";
import { FollowRequestActions } from "@/components/follow-request-actions";
import { followRequestsQuerySchema } from "@/lib/contracts/user-contracts";
import { listPendingFollowRequests } from "@/lib/follow-requests";

export const metadata: Metadata = { title: "Follow requests", robots: { index: false } };

export default async function FollowRequestsPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const session = await getAuthSession();
  if (!session?.user?.id) redirect("/login?callbackUrl=/account/follow-requests");

  const parsed = followRequestsQuerySchema.safeParse({ page: (await searchParams).page });
  const page = parsed.success ? parsed.data.page : 1;
  const { items, pagination } = await listPendingFollowRequests(session.user.id, page, 20);

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-6 py-10">
      <div>
        <p className="text-xs uppercase tracking-[0.28em] text-secondary">Account</p>
        <h1 className="font-serif text-3xl text-primary">Follow requests</h1>
        <p className="mt-1 text-sm text-on-surface-variant">People waiting for your approval to follow your private account.</p>
      </div>
      <Link href="/account" className="w-fit text-sm font-semibold text-secondary hover:text-primary">
        Back to settings
      </Link>

      {items.length === 0 ? <p className="text-sm text-on-surface-variant">No pending requests</p> : null}

      <ul className="grid gap-3">
        {items.map((request) => {
          const name = request.name ?? "Member";
          return (
            <li key={request.followerId} className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-white p-4 ring-1 ring-outline-variant/70">
              <div className="flex items-center gap-3">
                {request.image ? (
                  <>
                    {/* Plain <img>: avatars are served from the storage host, not optimized by next/image. */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={request.image} alt="" className="h-12 w-12 rounded-full object-cover ring-1 ring-outline-variant" />
                  </>
                ) : (
                  <div aria-hidden="true" className="grid h-12 w-12 place-items-center rounded-full bg-surface-low text-sm text-on-surface-variant ring-1 ring-outline-variant">
                    {name.slice(0, 1).toUpperCase()}
                  </div>
                )}
                <div>
                  <Link href={`/users/${request.followerId}`} className="font-serif text-lg text-primary hover:text-secondary">
                    {name}
                  </Link>
                  <p className="text-xs text-muted">Requested {request.createdAt.slice(0, 10)}</p>
                </div>
              </div>
              <FollowRequestActions followerId={request.followerId} name={name} />
            </li>
          );
        })}
      </ul>

      {pagination.totalPages > 1 ? (
        <nav aria-label="Pagination" className="flex items-center justify-between text-sm">
          {page > 1 ? (
            <Link href={`/account/follow-requests?page=${page - 1}`} className="font-semibold text-secondary hover:text-primary">
              Previous
            </Link>
          ) : (
            <span />
          )}
          <span className="text-on-surface-variant">
            Page {page} of {pagination.totalPages}
          </span>
          {page < pagination.totalPages ? (
            <Link href={`/account/follow-requests?page=${page + 1}`} className="font-semibold text-secondary hover:text-primary">
              Next
            </Link>
          ) : (
            <span />
          )}
        </nav>
      ) : null}
    </main>
  );
}
