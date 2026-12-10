import Link from "next/link";
import { getAuthSession } from "@/auth";

import { inputClass, primaryButtonClass, secondaryButtonClass } from "@/lib/client-utils";
import { BODY_TYPES, FUEL_TYPES, TRANSMISSIONS, labelForOption } from "@/lib/vehicle-attributes";
import { USER_SEARCH_MAX_QUERY, USER_SEARCH_MIN_QUERY, userSearchQuerySchema } from "@/lib/contracts/user-contracts";
import { getSearchViewerFromSession, searchUsers } from "@/lib/user-search";
import { listPublicVehicles, parseVehicleListParams } from "@/lib/vehicle-queries";
import { resolveViewer } from "@/lib/visibility";

// Every filter that must survive pagination links.
const FILTER_KEYS = [
  "q", "search", "manufacturer", "model", "year", "yearFrom", "yearTo", "sort", "color", "fuelType", "transmission", "bodyType",
] as const;

type SearchParams = Record<string, string | string[] | undefined>;

function firstValue(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function SearchTabs({ active, q }: { active: "cars" | "people"; q?: string }) {
  const carsHref = q ? `/vehicles?${new URLSearchParams({ q }).toString()}` : "/vehicles";
  const peopleHref = `/vehicles?${new URLSearchParams({ type: "people", ...(q ? { q } : {}) }).toString()}`;
  const base = "rounded-full px-4 py-2 text-sm font-semibold";
  const on = "bg-primary text-surface";
  const off = "text-primary hover:bg-surface-low";
  return (
    <nav aria-label="Search type" className="flex w-fit gap-1 rounded-full bg-surface-lowest p-1 ring-1 ring-outline-variant/70">
      <Link href={carsHref} aria-current={active === "cars" ? "page" : undefined} className={`${base} ${active === "cars" ? on : off}`}>
        Cars
      </Link>
      <Link href={peopleHref} aria-current={active === "people" ? "page" : undefined} className={`${base} ${active === "people" ? on : off}`}>
        People
      </Link>
    </nav>
  );
}

async function PeopleSearch({ params }: { params: SearchParams }) {
  const q = firstValue(params.q)?.trim() ?? "";
  const rawPage = firstValue(params.page)?.trim();
  const parsed = userSearchQuerySchema.safeParse({ q, ...(rawPage ? { page: rawPage } : {}) });
  const result = parsed.success ? await searchUsers(parsed.data, await getSearchViewerFromSession()) : null;

  function pageHref(page: number) {
    return `/vehicles?${new URLSearchParams({ type: "people", q, page: String(page) }).toString()}`;
  }

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-6 py-10 md:px-10">
      <header className="flex flex-col gap-4 rounded-3xl bg-surface-lowest/80 p-6 shadow-[0_20px_50px_rgba(27,28,21,0.06)] ring-1 ring-outline-variant/70">
        <div>
          <p className="text-xs uppercase tracking-[0.28em] text-secondary">Archive</p>
          <h1 className="font-serif text-3xl text-primary">Find people</h1>
          <p className="mt-1 text-sm text-on-surface-variant">Look up collectors and contributors by name.</p>
        </div>
        <SearchTabs active="people" q={q} />
      </header>

      <form className="grid gap-3 rounded-3xl bg-surface-low p-4 shadow-[0_14px_35px_rgba(27,28,21,0.05)] ring-1 ring-outline-variant/70">
        <input type="hidden" name="type" value="people" />
        <input
          name="q"
          type="search"
          defaultValue={q}
          aria-label="Search people by name"
          placeholder="Search people by name..."
          minLength={USER_SEARCH_MIN_QUERY}
          maxLength={USER_SEARCH_MAX_QUERY}
          className={inputClass}
        />
        <div className="flex gap-2">
          <button type="submit" className={primaryButtonClass}>Search</button>
          <Link href="/vehicles?type=people" className={secondaryButtonClass}>Reset</Link>
        </div>
      </form>

      {!result ? (
        <p className="text-sm text-on-surface-variant">
          {q === ""
            ? "Type a name to find people."
            : `Enter at least ${USER_SEARCH_MIN_QUERY} characters (at most ${USER_SEARCH_MAX_QUERY}) to search.`}
        </p>
      ) : (
        <>
          <p className="text-sm text-on-surface-variant">
            {result.pagination.total} {result.pagination.total === 1 ? "person" : "people"} found
          </p>
          <section className="grid gap-4 md:grid-cols-2">
            {result.items.length === 0 ? <p className="text-sm text-on-surface-variant">No people matched your search.</p> : null}
            {result.items.map((person) => (
              <article key={person.id} className="flex items-start gap-4 rounded-3xl bg-surface-lowest p-5 shadow-[0_20px_50px_rgba(27,28,21,0.06)] ring-1 ring-outline-variant/70">
                {person.image ? (
                  // Plain <img>: avatars are served from the storage host, not optimized by next/image.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={person.image} alt="" className="h-14 w-14 shrink-0 rounded-full object-cover ring-1 ring-outline-variant/70" />
                ) : (
                  <span aria-hidden="true" className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-surface-low font-serif text-xl text-secondary ring-1 ring-outline-variant/70">
                    {(person.name ?? "?").trim().charAt(0).toUpperCase() || "?"}
                  </span>
                )}
                <div className="min-w-0">
                  <h2 className="font-serif text-xl text-primary">
                    <Link href={`/users/${person.id}`} className="hover:text-secondary">{person.name ?? "Unnamed user"}</Link>
                  </h2>
                  {person.banned ? (
                    <span className="rounded-full bg-tertiary-surface px-2 py-1 text-xs text-tertiary ring-1 ring-outline-variant/70">Suspended</span>
                  ) : null}
                  {person.email ? <p className="truncate text-xs text-muted">{person.email}</p> : null}
                  {person.bio ? <p className="mt-1 text-sm text-on-surface-variant">{person.bio}</p> : null}
                  <p className="mt-2 text-xs text-muted">
                    {person.vehicleCount} vehicle{person.vehicleCount === 1 ? "" : "s"} • {person.followerCount} follower{person.followerCount === 1 ? "" : "s"}
                  </p>
                </div>
              </article>
            ))}
          </section>
          {result.pagination.totalPages > 1 ? (
            <nav aria-label="Pagination" className="flex items-center justify-between rounded-full bg-surface-low px-5 py-3 text-sm text-on-surface-variant ring-1 ring-outline-variant/70">
              {result.pagination.page > 1 ? (
                <Link href={pageHref(result.pagination.page - 1)} className="font-semibold text-secondary hover:text-primary">Previous</Link>
              ) : (
                <span className="opacity-40">Previous</span>
              )}
              <span>Page {result.pagination.page} of {result.pagination.totalPages}</span>
              {result.pagination.page < result.pagination.totalPages ? (
                <Link href={pageHref(result.pagination.page + 1)} className="font-semibold text-secondary hover:text-primary">Next</Link>
              ) : (
                <span className="opacity-40">Next</span>
              )}
            </nav>
          ) : null}
        </>
      )}
    </main>
  );
}

// Public vehicle archive with server-side filtering and pagination (shares logic with GET /api/vehicles).
// `?type=people` switches the page to people search (shares logic with GET /api/users).
export default async function VehiclesPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  if (firstValue(params.type) === "people") {
    return <PeopleSearch params={params} />;
  }
  const parsed = parseVehicleListParams(params);
  // Invalid filters (e.g. year=abc) fall back to defaults instead of crashing the page.
  const filtersInvalid = !parsed.success;
  const query = parsed.success ? parsed.data : parseVehicleListParams({}).data!;

  const viewer = await resolveViewer((await getAuthSession())?.user?.id);
  const { items: vehicles, pagination } = await listPublicVehicles(query, viewer);

  // Preserve active filters in pagination links.
  function pageHref(page: number) {
    const next = new URLSearchParams();
    for (const key of FILTER_KEYS) {
      const value = firstValue(params[key])?.trim();
      if (value) next.set(key, value);
    }
    next.set("page", String(page));
    return `/vehicles?${next.toString()}`;
  }

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-6 py-10 md:px-10">
      <header className="flex flex-wrap items-end justify-between gap-4 rounded-3xl bg-surface-lowest/80 p-6 shadow-[0_20px_50px_rgba(27,28,21,0.06)] ring-1 ring-outline-variant/70">
        <div>
          <p className="text-xs uppercase tracking-[0.28em] text-secondary">Archive</p>
          <h1 className="font-serif text-3xl text-primary">Vehicle Archive</h1>
          <p className="mt-1 text-sm text-on-surface-variant">Browse and search Sri Lankan vehicle history records.</p>
          <div className="mt-3">
            <SearchTabs active="cars" q={firstValue(params.q)?.trim()} />
          </div>
        </div>
        <Link
          href="/vehicles/new"
          className="rounded-full bg-primary px-4 py-2 text-sm font-semibold text-surface hover:bg-primary-container"
        >
          Add Vehicle
        </Link>
      </header>

      <form className="grid gap-3 rounded-3xl bg-surface-low p-4 shadow-[0_14px_35px_rgba(27,28,21,0.05)] ring-1 ring-outline-variant/70">
        <input
          name="q"
          type="search"
          defaultValue={firstValue(params.q)}
          aria-label="Search the archive"
          placeholder="Search make, model, story, plate..."
          className={inputClass}
        />
        <div className="grid gap-3 md:grid-cols-5">
          <input name="search" defaultValue={firstValue(params.search)} aria-label="Plate / Unique ID" placeholder="Plate / Unique ID" className={inputClass} />
          <input name="manufacturer" defaultValue={firstValue(params.manufacturer)} aria-label="Manufacturer" placeholder="Manufacturer" className={inputClass} />
          <input name="model" defaultValue={firstValue(params.model)} aria-label="Model" placeholder="Model" className={inputClass} />
          <input name="year" defaultValue={firstValue(params.year)} aria-label="Year" placeholder="Year" className={inputClass} />
          <label className="grid gap-1 text-xs text-on-surface-variant">
            Sort by
            <select name="sort" defaultValue={firstValue(params.sort) ?? ""} className={inputClass}>
              <option value="">Default</option>
              <option value="newest">Newest added</option>
              <option value="oldest">Oldest added</option>
              <option value="year_desc">Year, newest first</option>
              <option value="year_asc">Year, oldest first</option>
              <option value="name">Make and model</option>
              <option value="relevance">Best match</option>
            </select>
          </label>
        </div>
        <div className="grid gap-3 md:grid-cols-6">
          <label className="grid gap-1 text-xs text-on-surface-variant">
            Year from
            <input name="yearFrom" type="number" min={1886} max={2100} defaultValue={firstValue(params.yearFrom)} className={inputClass} />
          </label>
          <label className="grid gap-1 text-xs text-on-surface-variant">
            Year to
            <input name="yearTo" type="number" min={1886} max={2100} defaultValue={firstValue(params.yearTo)} className={inputClass} />
          </label>
          <label className="grid gap-1 text-xs text-on-surface-variant">
            Colour
            <input name="color" defaultValue={firstValue(params.color)} className={inputClass} />
          </label>
          <label className="grid gap-1 text-xs text-on-surface-variant">
            Fuel
            <select name="fuelType" defaultValue={firstValue(params.fuelType) ?? ""} className={inputClass}>
              <option value="">Any</option>
              {FUEL_TYPES.map((value) => <option key={value} value={value}>{labelForOption(value)}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-xs text-on-surface-variant">
            Transmission
            <select name="transmission" defaultValue={firstValue(params.transmission) ?? ""} className={inputClass}>
              <option value="">Any</option>
              {TRANSMISSIONS.map((value) => <option key={value} value={value}>{labelForOption(value)}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-xs text-on-surface-variant">
            Body type
            <select name="bodyType" defaultValue={firstValue(params.bodyType) ?? ""} className={inputClass}>
              <option value="">Any</option>
              {BODY_TYPES.map((value) => <option key={value} value={value}>{labelForOption(value)}</option>)}
            </select>
          </label>
        </div>
        <div className="flex gap-2">
          <button type="submit" className={primaryButtonClass}>Search</button>
          <Link href="/vehicles" className={secondaryButtonClass}>Reset</Link>
        </div>
      </form>

      {filtersInvalid ? (
        <p className="rounded-full bg-tertiary-surface px-4 py-2 text-sm text-tertiary ring-1 ring-outline-variant/70">
          Some filters were invalid and were ignored.
        </p>
      ) : null}

      <p className="text-sm text-on-surface-variant">
        {pagination.total} vehicle{pagination.total === 1 ? "" : "s"} found
      </p>

      <section className="grid gap-4 md:grid-cols-2">
        {vehicles.length === 0 ? (
          <p className="text-sm text-on-surface-variant">No vehicles matched your filters.</p>
        ) : null}

        {vehicles.map((vehicle) => (
          <article key={vehicle.id} className="rounded-3xl bg-surface-lowest p-5 shadow-[0_20px_50px_rgba(27,28,21,0.06)] ring-1 ring-outline-variant/70">
            <div className="flex items-start justify-between gap-2">
              <h2 className="font-serif text-xl text-primary">
                {vehicle.manufacturer} {vehicle.model}
              </h2>
              <span className="rounded-full bg-surface-low px-2 py-1 text-xs text-secondary ring-1 ring-outline-variant/70">
                {vehicle.year}
              </span>
            </div>

            <p className="mt-2 text-sm text-on-surface-variant">Unique ID: {vehicle.uniqueIdentifier}</p>
            <p className="text-sm text-on-surface-variant">Plate: {vehicle.licensePlate ?? "Not set"}</p>
            <p className="text-sm text-on-surface-variant">Events: {vehicle._count.events} • Photos: {vehicle._count.photos}</p>
            <p className="mt-2 text-xs text-muted">Added by {vehicle.createdBy.name ?? "Unknown"}</p>

            <Link
              href={`/vehicles/${vehicle.id}`}
              className="mt-4 inline-block text-sm font-semibold text-secondary hover:text-primary"
            >
              View Details
            </Link>
          </article>
        ))}
      </section>

      {pagination.totalPages > 1 ? (
        <nav aria-label="Pagination" className="flex items-center justify-between rounded-full bg-surface-low px-5 py-3 text-sm text-on-surface-variant ring-1 ring-outline-variant/70">
          {pagination.page > 1 ? (
            <Link href={pageHref(pagination.page - 1)} className="font-semibold text-secondary hover:text-primary">
              Previous
            </Link>
          ) : (
            <span className="opacity-40">Previous</span>
          )}
          <span>
            Page {pagination.page} of {pagination.totalPages}
          </span>
          {pagination.page < pagination.totalPages ? (
            <Link href={pageHref(pagination.page + 1)} className="font-semibold text-secondary hover:text-primary">
              Next
            </Link>
          ) : (
            <span className="opacity-40">Next</span>
          )}
        </nav>
      ) : null}
    </main>
  );
}
