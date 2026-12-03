"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";

export default function RegisterPage() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    const form = new FormData(e.currentTarget);
    const payload = {
      name: String(form.get("name") ?? "").trim(),
      email: String(form.get("email") ?? "").trim(),
      password: String(form.get("password") ?? ""),
    };

    // Registration is server-validated and password hashing happens in the API route.
    const response = await fetch("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const result = await response.json().catch(() => null);
      setError(result?.error ?? "Failed to register.");
      setLoading(false);
      return;
    }

    // Redirect with a flag so login can show a success state.
    router.push("/login?registered=1");
  }

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-5 px-6 py-12">
      <div className="rounded-[1.75rem] bg-surface-lowest p-8 shadow-[0_20px_50px_rgba(27,28,21,0.06)] ring-1 ring-outline-variant/70">
        <p className="text-xs uppercase tracking-[0.28em] text-secondary">Join the archive</p>
        <h1 className="mt-2 font-serif text-3xl text-primary">Create Account</h1>
        <p className="mt-2 text-sm text-on-surface-variant">Register to contribute vehicle history and photo records.</p>

        {error ? (
          <p id="form-error" role="alert" className="mt-4 rounded-full bg-tertiary-surface px-3 py-2 text-sm text-tertiary ring-1 ring-outline-variant/70">{error}</p>
        ) : null}

        <form onSubmit={handleSubmit} className="mt-5 grid gap-3">
          <input
            name="name"
            required
            minLength={2}
            maxLength={100}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "form-error" : undefined}
            aria-label="Name" placeholder="Name"
            className="rounded-full border border-outline-variant bg-surface px-3 py-2 text-sm text-primary placeholder:text-muted"
          />
          <input
            name="email"
            type="email"
            required
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "form-error" : undefined}
            aria-label="Email" placeholder="Email"
            className="rounded-full border border-outline-variant bg-surface px-3 py-2 text-sm text-primary placeholder:text-muted"
          />
          <input
            name="password"
            type="password"
            required
            minLength={8}
            maxLength={128}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "form-error" : undefined}
            aria-label="Password (min 8 chars)" placeholder="Password (min 8 chars)"
            className="rounded-full border border-outline-variant bg-surface px-3 py-2 text-sm text-primary placeholder:text-muted"
          />
          <button
            type="submit"
            disabled={loading}
            className="rounded-full bg-primary px-4 py-2 text-sm font-semibold text-surface hover:bg-primary-container disabled:opacity-60"
          >
            {loading ? "Creating account..." : "Create Account"}
          </button>
        </form>

        <p className="mt-4 text-sm text-on-surface-variant">
          Already registered? <Link href="/login" className="font-semibold text-secondary hover:text-primary">Sign in</Link>
        </p>
      </div>
    </main>
  );
}
