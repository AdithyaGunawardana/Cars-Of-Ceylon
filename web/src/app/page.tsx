import Link from "next/link";
import { getAuthSession } from "@/auth";
import { prisma } from "@/lib/prisma";
import { resolveReadUrl } from "@/lib/read-url";
import { publiclyIndexable } from "@/lib/seo";
import { listedContentWhere } from "@/lib/visibility";

// Live numbers and recent records: render per request (no database at build time).
export const dynamic = "force-dynamic";

const cardClass =
  "rounded-2xl bg-surface-lowest p-5 shadow-[0_20px_50px_rgba(27,28,21,0.06)] ring-1 ring-outline-variant/70";

// The landing page shows the public archive as a signed-out visitor sees it (lib/visibility.ts, viewer null), for
// everyone: no private-account content, whoever is signed in.
export default async function Home() {
  const [session, vehicleCount, eventCount, photoCount, recent] = await Promise.all([
    getAuthSession(),
    prisma.vehicle.count({ where: publiclyIndexable }),
    prisma.vehicleEvent.count({ where: listedContentWhere(null) }),
    prisma.vehiclePhoto.count({ where: listedContentWhere(null) }),
    prisma.vehicle.findMany({
      where: publiclyIndexable,
      orderBy: { createdAt: "desc" },
      take: 6,
      select: {
        id: true,
        manufacturer: true,
        model: true,
        year: true,
        photos: { where: { hiddenAt: null }, orderBy: { createdAt: "asc" }, take: 1, select: { url: true, storageKey: true } },
        _count: { select: { events: true } },
      },
    }),
  ]);
  const recentCards = await Promise.all(
    recent.map(async (vehicle) => ({
      ...vehicle,
      coverUrl: vehicle.photos[0] ? await resolveReadUrl(vehicle.photos[0].storageKey, vehicle.photos[0].url) : null,
    })),
  );
  const signedIn = Boolean(session?.user?.id);

  return (
    <main className="text-primary">
      <section className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-6 py-16 md:px-10 md:py-24">
        <p className="text-sm uppercase tracking-[0.28em] text-secondary">Cars of Ceylon</p>
        <h1 className="max-w-3xl font-serif text-4xl leading-tight md:text-6xl">
          Preserve the history of Sri Lankan vehicles with photos, stories, and verified records.
        </h1>
        <p className="max-w-2xl text-lg text-on-surface-variant">
          From Morris Minors to Land Rovers: build a timeline for every car, share its photos, and follow the people who
          keep these machines on the road.
        </p>
        <div className="flex flex-wrap gap-3">
          <Link href="/vehicles" className="rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-surface hover:bg-primary-container">
            Browse the archive
          </Link>
          <Link
            href={signedIn ? "/vehicles/new" : "/register"}
            className="rounded-full border border-outline-variant px-5 py-2.5 text-sm font-semibold text-primary hover:bg-surface-low"
          >
            {signedIn ? "Add a vehicle" : "Join the archive"}
          </Link>
        </div>

        <dl className="grid grid-cols-3 gap-4 md:max-w-xl" aria-label="Archive statistics">
          {[
            ["Vehicles", vehicleCount],
            ["Timeline events", eventCount],
            ["Photos", photoCount],
          ].map(([label, value]) => (
            <div key={label} className={`${cardClass} !p-4 sm:!p-5`}>
              {/* break-normal: these are fixed labels, never break them mid-word (the global rule for user text would). */}
              <dt className="break-normal text-[11px] uppercase tracking-[0.12em] text-secondary sm:text-xs sm:tracking-[0.2em]">{label}</dt>
              <dd className="mt-1 font-serif text-3xl">{value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="mx-auto w-full max-w-6xl px-6 pb-16 md:px-10">
        <div className="flex items-end justify-between">
          <h2 className="font-serif text-2xl">Recently added</h2>
          <Link href="/vehicles" className="text-sm font-semibold text-secondary hover:text-primary">
            See all
          </Link>
        </div>
        {recent.length === 0 ? (
          <p className="mt-4 text-sm text-on-surface-variant">No vehicles have been published yet. Be the first to add one.</p>
        ) : (
          <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {recentCards.map((vehicle) => (
              <li key={vehicle.id}>
                <Link href={`/vehicles/${vehicle.id}`} className={`${cardClass} block overflow-hidden p-0 hover:ring-secondary`}>
                  <div className="aspect-[16/10] bg-surface-low">
                    {vehicle.coverUrl ? (
                      <>
                        {/* Plain <img>: photos are served from the storage host, not optimized by next/image. */}
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={vehicle.coverUrl} alt={`${vehicle.manufacturer} ${vehicle.model}`} className="h-full w-full object-cover" />
                      </>
                    ) : null}
                  </div>
                  <div className="p-4">
                    <p className="font-serif text-lg">
                      {vehicle.year} {vehicle.manufacturer} {vehicle.model}
                    </p>
                    <p className="text-xs text-muted">{vehicle._count.events} timeline events</p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mx-auto grid w-full max-w-6xl gap-4 px-6 pb-20 md:grid-cols-3 md:px-10">
        <article className={cardClass}>
          <h2 className="font-serif text-lg">Vehicle archive</h2>
          <p className="mt-2 text-sm text-on-surface-variant">Identifier, plate, make, model, year, and the story behind each car.</p>
        </article>
        <article className={cardClass}>
          <h2 className="font-serif text-lg">Living timelines</h2>
          <p className="mt-2 text-sm text-on-surface-variant">Service, ownership changes, inspections, incidents, and modifications, in order.</p>
        </article>
        <article className={cardClass}>
          <h2 className="font-serif text-lg">Community moderated</h2>
          <p className="mt-2 text-sm text-on-surface-variant">Reports, review workflows, and an audit trail keep the records trustworthy.</p>
        </article>
      </section>
    </main>
  );
}
