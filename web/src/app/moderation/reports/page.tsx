import Link from "next/link";
import { getAuthSession } from "@/auth";
import { ModerationReportsBoard } from "@/components/moderation-reports-board";
import { viewerFromSession } from "@/lib/visibility";
import { listReports, parseReportListParams } from "@/lib/report-queries";

export default async function ModerationReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string; pageSize?: string }>;
}) {
  const session = await getAuthSession();

  if (!session?.user?.id) {
    return (
      <main className="mx-auto flex w-full max-w-4xl flex-col gap-4 px-6 py-10 md:px-10">
        <h1 className="font-serif text-3xl text-primary">Moderation Reports</h1>
        <p className="text-sm text-on-surface-variant">You need to sign in to access moderation tools.</p>
        <Link
          href="/login?callbackUrl=/moderation/reports"
          className="w-fit rounded-full bg-primary px-4 py-2 text-sm font-semibold text-surface hover:bg-primary-container"
        >
          Sign in
        </Link>
      </main>
    );
  }

  // Suspended moderators (and sessions signed out by a password reset) get no moderator reach, like the API.
  const currentUser = await viewerFromSession(session);

  if (!currentUser || (currentUser.role !== "MODERATOR" && currentUser.role !== "ADMIN")) {
    return (
      <main className="mx-auto flex w-full max-w-4xl flex-col gap-4 px-6 py-10 md:px-10">
        <h1 className="font-serif text-3xl text-primary">Moderation Reports</h1>
        <p className="rounded-full bg-tertiary-surface px-4 py-2 text-sm text-tertiary ring-1 ring-outline-variant/70">
          You do not have permission to access this page.
        </p>
      </main>
    );
  }

  const params = await searchParams;
  const query = parseReportListParams(params);
  const { items, pagination } = await listReports(query);
  const safePage = pagination.page;
  const status = query.status;
  const totalPages = Math.max(1, pagination.totalPages);
  const total = pagination.total;

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-6 py-10 md:px-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-serif text-3xl text-primary">Moderation Reports</h1>
        <div className="flex flex-wrap gap-2 text-xs">
          <Link href="/moderation/reports" className="rounded-full border border-outline-variant px-3 py-1 text-primary hover:bg-surface-low">
            All
          </Link>
          <Link href="/moderation/reports?status=PENDING" className="rounded-full border border-outline-variant px-3 py-1 text-primary hover:bg-surface-low">
            Pending
          </Link>
          <Link href="/moderation/reports?status=REVIEWING" className="rounded-full border border-outline-variant px-3 py-1 text-primary hover:bg-surface-low">
            Reviewing
          </Link>
          <Link href="/moderation/reports?status=RESOLVED" className="rounded-full border border-outline-variant px-3 py-1 text-primary hover:bg-surface-low">
            Resolved
          </Link>
          <Link href="/moderation/log" className="rounded-full bg-primary px-3 py-1 text-surface hover:bg-primary-container">
            Audit log
          </Link>
          <Link href="/moderation/reports?status=REJECTED" className="rounded-full border border-outline-variant px-3 py-1 text-primary hover:bg-surface-low">
            Rejected
          </Link>
        </div>
      </div>

      <ModerationReportsBoard reports={items} />

      <div className="flex items-center justify-between rounded-full bg-surface-low px-5 py-3 text-sm text-on-surface-variant ring-1 ring-outline-variant/70">
        <p>
          Page {safePage} of {totalPages} ({total} total)
        </p>
        <div className="flex gap-2">
          <Link
            href={`/moderation/reports?page=${Math.max(1, safePage - 1)}${status ? `&status=${status}` : ""}`}
            className="rounded-full border border-outline-variant px-3 py-1 hover:bg-white"
          >
            Previous
          </Link>
          <Link
            href={`/moderation/reports?page=${Math.min(totalPages, safePage + 1)}${status ? `&status=${status}` : ""}`}
            className="rounded-full border border-outline-variant px-3 py-1 hover:bg-white"
          >
            Next
          </Link>
        </div>
      </div>
    </main>
  );
}
