import Link from "next/link";
import { redirect } from "next/navigation";
import { getAuthSession } from "@/auth";
import { EmailVerificationNotice } from "@/components/email-verification-notice";
import { AccountSettingsForm } from "@/components/account-settings-form";
import { prisma } from "@/lib/prisma";
import { resolveNullableReadUrl } from "@/lib/read-url";
import { getUploadStorageConfig } from "@/lib/upload-config";

export default async function AccountPage() {
  const session = await getAuthSession();
  if (!session?.user?.id) redirect("/login?callbackUrl=/account");

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { name: true, email: true, image: true, avatarKey: true, profile: true, emailVerified: true },
  });
  if (!user) redirect("/login?callbackUrl=/account");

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
      <AccountSettingsForm
        initial={{ name: user.name ?? "", bio: typeof bio === "string" ? bio : "", image: (await resolveNullableReadUrl(user.avatarKey, user.image)) ?? "" }}
        storageEnabled={Boolean(getUploadStorageConfig())}
      />
    </main>
  );
}
