"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, useState } from "react";
import { Suspense } from "react";
import { signIn } from "next-auth/react";
import { signInErrorMessage } from "@/lib/sign-in-errors";

function LoginPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  // Preserve intended destination after authentication.
  const callbackUrl = searchParams.get("callbackUrl") ?? "/vehicles";
  const registered = searchParams.get("registered") === "1";
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const form = new FormData(e.currentTarget);
    const email = String(form.get("email") ?? "");
    const password = String(form.get("password") ?? "");

    const result = await signIn("credentials", {
      redirect: false,
      email,
      password,
      callbackUrl,
    });

    if (!result || result.error) {
      setError(signInErrorMessage(result?.error));
      setLoading(false);
      return;
    }

    router.push(result.url ?? callbackUrl);
    // The root layout (nav, role) is server-rendered; refresh so it picks up the new session.
    router.refresh();
  }

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-5 px-6 py-12">
      <div className="rounded-[1.75rem] bg-surface-lowest p-8 shadow-[0_20px_50px_rgba(27,28,21,0.06)] ring-1 ring-outline-variant/70">
        <p className="text-xs uppercase tracking-[0.28em] text-secondary">Welcome back</p>
        <h1 className="mt-2 font-serif text-3xl text-primary">Sign In</h1>
        <p className="mt-2 text-sm text-on-surface-variant">Access your account to add and manage vehicle records.</p>

        {registered ? (
          <p className="mt-4 rounded-full bg-surface-low px-3 py-2 text-sm text-on-surface-variant ring-1 ring-outline-variant/70">
            Registration successful. You can sign in now.
          </p>
        ) : null}

        {error ? (
          <p id="form-error" role="alert" className="mt-4 rounded-full bg-tertiary-surface px-3 py-2 text-sm text-tertiary ring-1 ring-outline-variant/70">{error}</p>
        ) : null}

        <form onSubmit={handleSubmit} className="mt-5 grid gap-3">
          <input
            type="email"
            name="email"
            required
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "form-error" : undefined}
            aria-label="Email" placeholder="Email"
            className="rounded-full border border-outline-variant bg-surface px-3 py-2 text-sm text-primary placeholder:text-muted"
          />
          <input
            type="password"
            name="password"
            required
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "form-error" : undefined}
            aria-label="Password" placeholder="Password"
            className="rounded-full border border-outline-variant bg-surface px-3 py-2 text-sm text-primary placeholder:text-muted"
          />
          <button
            type="submit"
            disabled={loading}
            className="rounded-full bg-primary px-4 py-2 text-sm font-semibold text-surface hover:bg-primary-container disabled:opacity-60"
          >
            {loading ? "Signing in..." : "Sign In"}
          </button>
        </form>

        <p className="mt-4 text-sm text-on-surface-variant">
          <Link href="/forgot-password" className="font-semibold text-secondary hover:text-primary">Forgot your password?</Link>
        </p>
        <p className="mt-2 text-sm text-on-surface-variant">
          No account yet? <Link href="/register" className="font-semibold text-secondary hover:text-primary">Create one</Link>
        </p>
      </div>
    </main>
  );
}

export default function LoginPage() {
  return (
    // Keep useSearchParams in a Suspense boundary to satisfy App Router rendering requirements.
    <Suspense fallback={<main className="mx-auto w-full max-w-md px-6 py-10 text-sm text-on-surface-variant">Loading...</main>}>
      <LoginPageContent />
    </Suspense>
  );
}
