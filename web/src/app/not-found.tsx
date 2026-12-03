import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col items-start gap-4 px-6 py-24">
      <p className="text-xs uppercase tracking-[0.28em] text-secondary">404</p>
      <h1 className="font-serif text-3xl text-primary">We could not find that page</h1>
      <p className="text-sm text-on-surface-variant">It may have been removed, hidden, or never existed.</p>
      <Link
        href="/vehicles"
        className="rounded-full bg-primary px-4 py-2 text-sm font-semibold text-surface hover:bg-primary-container"
      >
        Browse vehicles
      </Link>
    </main>
  );
}
