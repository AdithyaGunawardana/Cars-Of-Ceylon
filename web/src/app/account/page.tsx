import Link from "next/link";
import { redirect } from "next/navigation";
import { getAuthSession } from "@/auth";
import { EmailVerificationNotice } from "@/components/email-verification-notice";
import { AccountSettingsForm } from "@/components/account-settings-form";
import { countPendingFollowRequests } from "@/lib/follow-requests";
import { pendingRequestsLabel } from "@/lib/follow-ui";
import { listOwnReports } from "@/lib/account-reports";
import { loadAuthzUser } from "@/lib/api-auth";
import { prisma } from "@/lib/prisma";
import { resolveNullableReadUrl } from "@/lib/read-url";
import { getUploadStorageConfig } from "@/lib/upload-config";

export default async function AccountPage() {
  const session = await getAuthSession();
  if (!session?.user?.id) redirect("/login?callbackUrl=/account");

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { name: true, email: true, image: true, avatarKey: true, profile: true, emailVerified: true, profileVisibility: true },
  });
  if (!user) redirect("/login?callbackUrl=/account");

  const loaded = await loadAuthzUser(session.user.id);
  const { items: reports } = loaded.ok
    ? await listOwnReports(loaded.user, session.user.id, { page: 1, pageSize: 20 })
    : { items: [] };

  const pendingRequests = await countPendingFollowRequests(session.user.id);

  const bio = user.profile && typeof user.profile === "object" ? (user.profile as { bio?: unknown }).bio : "";

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-6 py-10">
      <div>
        <p className="text-xs uppercase tracking-[0.28em] text-secondary">Account</p>
        <h1 className="font-serif text-3xl text-primary">Settings</h1>
        <p className="mt-1 text-sm text-on-surface-variant">Signed in as {user.email}</p>
      </div>
      <EmailVerificationNotice email={user.email} verified={Boolean(user.emailVerified)} />
      <Link href="/account/vehicles" className="w-fit text-sm font-semibold text-secondary hover:text-primary">
        Deleted vehicles (restore within 30 days)
      </Link>
      <Link href="/account/follow-requests" className="w-fit text-sm font-semibold text-secondary hover:text-primary">
        {pendingRequestsLabel(pendingRequests)}
      </Link>
      <AccountSettingsForm
        initial={{ profileVisibility: user.profileVisibility, name: user.name ?? "", bio: typeof bio === "string" ? bio : "", image: (await resolveNullableReadUrl(user.avatarKey, user.image)) ?? "" }}
        storageEnabled={Boolean(getUploadStorageConfig())}
      />
      <section className="grid gap-3">
        <h2 className="font-serif text-xl text-primary">My reports</h2>
        {reports.length === 0 ? <p className="text-sm text-on-surface-variant">You have not reported anything.</p> : null}
        <ul className="grid gap-3">
          {reports.map((report) => (
            <li key={report.id} className="rounded-2xl bg-white p-4 ring-1 ring-outline-variant/70">
              <p className="font-serif text-lg text-primary">
                {report.vehicle ? `${report.vehicle.year} ${report.vehicle.manufacturer} ${report.vehicle.model}` : "Vehicle no longer available"}
              </p>
              <p className="text-sm text-on-surface-variant">{report.reason}</p>
              <p className="text-xs text-muted">
                {report.status} - {report.createdAt.slice(0, 10)}
              </p>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
