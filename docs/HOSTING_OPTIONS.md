# Hosting options for P5

Research for the first P5 item in `docs/TODO.md` ("Decide the hosting target"). **This is a comparison, not a decision: the owner picks.**
All prices and limits were read from the vendor pages listed under "Sources" on **2026-12-03** and change often; re-check before paying.
Labels: **observed** = read directly on the cited page; **inferred** = my reading or arithmetic; **unknown** = not found, verify.

## What the app needs from a host

From `docs/TODO.md` (P5), `web/README.md` and `docs/HANDOFF.md`:

- Next 16 + Prisma 7 on Node 26 (the Dockerfile and `.nvmrc` already pin Node 26).
- Postgres, with `prisma migrate deploy` run at release time.
- An S3-compatible bucket (browsers upload with presigned `PUT`, so the bucket needs CORS for the site origin). Cloudflare R2 fits any host.
- A daily `npm run storage:cleanup -- --apply` (needs `DATABASE_URL` and `UPLOAD_S3_*`; currently runs through `tsx`, a dev dependency, so P5 must make it runnable in the production image).
- A shared rate-limit store (Redis) once there is more than one instance.
- Email through `SMTP_URL` + `MAIL_FROM` (nodemailer). Production sends nothing without it.
- Secrets handling, logs, a health endpoint, DB backups, a deploy pipeline, HTTPS (the mobile production build refuses a non-HTTPS API).
- Users in Sri Lanka: the nearest regions matter for latency.

## Answer first

| Budget | Suggested option | Why (short) |
|---|---|---|
| About $0 (staging only) | Option 1 on **Fly.io Free plan**, with R2 free tier and Resend SMTP. Railway Free only if email goes through Resend's HTTP API (needs a code change; Railway Free has no SMTP) | Gives the "free-tier staging deploy early" that TODO asks for. Not for real users (sleeping or tiny instances). Do not use Render Free for the app if email must work (Render Free blocks SMTP ports 25/465/587, see below). |
| About $5-15/month | Option 1 on **Fly.io** (Singapore), R2, Resend SMTP; or **Railway Hobby** (Singapore) only with Resend's HTTP API (needs a code change, since Hobby has no outbound SMTP) | Real always-on app, managed Postgres, Singapore region, Docker image reused. Single instance means the in-memory rate limiter still works. |
| $15-40/month or "must not babysit" | Option 1 on **Render** paid (web $7 + Postgres from $6 plus extras) or **Railway Pro** (SMTP is available on Pro and above) | PITR backups, built-in cron jobs, more support; Render's nearest region is Singapore. |
| Lowest price per resource, owner comfortable with ops | Option 3, a **Hetzner Singapore VPS** with Docker Compose (about EUR 5-6/month plus backups) | Full control, Redis and Postgres on the same box, cron is plain system cron. You own patching, backups and monitoring. |
| Option 2 (Vercel + managed Postgres) | Works technically, **least natural fit** for this project | Hobby is non-commercial, cron is once per day (enough for cleanup), but the app needs Redis for the rate limiter, and the repo's Docker/cleanup work would be unused. Pick it only if serverless scale-out or Vercel previews matter more than simplicity. |

(Recommendations are inferred from the evidence below.)

## Comparison at a glance

| | 1. PaaS + managed Postgres | 2. Vercel + managed Postgres | 3. VPS + Docker Compose |
|---|---|---|---|
| Fit with current repo | Best: reuses `web/Dockerfile` | Needs Next build on Vercel, Dockerfile unused | Best: reuses Dockerfile, compose already exists for dev |
| Node 26 | Via Docker: any version. Observed: Railway/Render/Fly run images | Observed: Vercel offers Node 26.x (default), 24.x, 22.x | Via Docker: any version |
| Postgres | Managed (Railway, Render, Fly Managed Postgres) | Neon (Free: 1 GB, scale to zero) or similar | Container or self-managed; you back it up |
| Daily cleanup cron | Railway cron service, Render cron job, Fly scheduled Machine | Vercel Cron, Hobby: once per day, +/-59 min precision | System cron or a cron container |
| Shared rate-limit store | Redis add-on (Render Key Value has a free plan) or in-memory on one instance | Redis required (serverless instances do not share memory) | Redis container |
| Sri Lanka latency | Singapore on Railway, Render, Fly | `sin1` and `bom1` (Mumbai) function regions; Neon Singapore | Hetzner Singapore |
| Backups | Provider-specific (below) | Neon history window (below) | You build them |
| Ops burden | Low | Low | High |

Latency note: no Colombo-to-Singapore or Colombo-to-Mumbai figure was found on any vendor page read (unknown; searched only the vendor pricing, region and docs pages listed here, 2026-12-04). Singapore and Mumbai are the nearest listed regions (Mumbai only on Vercel among the options here; Railway, Render, Fly and Hetzner offer Singapore, not Mumbai, in the pages read). Measure with a real request from a Sri Lankan connection before committing (open question 1).

## Option 1: PaaS with managed Postgres

### Railway
- Plans (observed): Free $0/month with $5 of free usage, no credit card, "for small apps that can sleep when idle"; Hobby $5/month (includes $5 usage); Pro $20/month. Free resources: 0.5 GB RAM, 1 vCPU, 0.5 GB volume. Usage pricing: RAM $10/GB/month, CPU $20/vCPU/month, egress $0.05/GB, volumes $0.15/GB/month.
- Singapore region exists (observed: "Southeast Asia, Singapore").
- Cron (observed): a service with a cron schedule runs its start command on a UTC schedule and must exit when done. That matches `storage:cleanup`.
- Backups (observed, 2026-12-04): volume backups can be scheduled Daily (kept 6 days), Weekly (kept 27 days) or Monthly (kept 89 days), plus manual backups (limited to 50% of the volume size); billed at volume rates for the incremental size; wiping a volume deletes its backups; restores only into the same project and environment; the docs call the feature "newer ... still under development". The Postgres docs recommend the native Backups feature for databases. Which plans include backups was not stated on the pages read (unknown). Source: <https://docs.railway.com/volumes/backups>, <https://docs.railway.com/databases/postgresql>.
- Email (observed, 2026-12-04): **outbound SMTP is disabled on Free, Trial and Hobby; it is available only on Pro and above.** Those plans must use an HTTPS email API. So `SMTP_URL` with Resend SMTP does not work on Railway Free or Hobby (inferred: a small code change to use Resend's HTTP API would be needed, or Pro at $20/month). Source: <https://docs.railway.com/networking/outbound-networking>.
- Source: <https://docs.railway.com/reference/pricing/plans>, <https://docs.railway.com/reference/regions>, <https://docs.railway.com/cron-jobs>, accessed 2026-12-03; items marked 2026-12-04 accessed on that date.

### Render
- Free (observed): web services sleep after 15 minutes idle (about 1 minute cold start), 750 free instance hours per month, ephemeral filesystem; **free Postgres is 1 GB and expires 30 days after creation, deleted after a 14-day grace period**; **free web services cannot send outbound traffic on ports 25, 465 or 587 (SMTP)**. A Free Key Value (Redis-compatible) instance exists.
- Paid (observed on pricing page; table text parsed, so treat exact pairings as inferred): web Starter $7/month (512 MB); Postgres plans from about $6/month (256 MB) up; Key Value Starter $10 or $20/month tiers are listed; cron jobs billed per minute of run time (about $0.00016/minute for the smallest size).
- Regions (observed): Oregon, Ohio, Virginia, Frankfurt, **Singapore**. A region cannot be changed later.
- Backups (observed): paid Postgres has point-in-time recovery, past 3 days on the Hobby workspace plan, 7 days on Pro or higher; logical backups kept 7 days.
- Cron: a native Cron Job service type, cannot use a persistent disk (fine, the script uses S3 and Postgres).
- Consequence for this app (inferred): staging on Render Free cannot send real email over SMTP, which blocks the "real-service checks" in P3. Use a paid web instance, or an email provider reachable over an allowed port.
- Sources: <https://render.com/docs/free.md>, <https://render.com/pricing>, <https://render.com/docs/regions.md>, <https://render.com/docs/postgresql-backups.md>, <https://render.com/docs/cronjobs.md>, accessed 2026-12-03.

### Fly.io
- Pricing (observed): no monthly platform fee, pay as you go. Smallest always-on Machine (shared-cpu-1x, 256 MB) $2.19/month; 512 MB $3.69/month; 1 GB $6.70/month (Ashburn). Fly's own example: 512 MB web Machine + 10 GB volume + Managed Postgres Developer plan about **$9.39/month**.
- Free plan (observed): personal organisations get $1 credit with no card, and $5 of usage per month once a card is added; up to 3 Machines. Managed Postgres Developer plan is $4/month, 5 GB, 20 connections, two-node cluster (observed).
- Singapore (`sin`) is a listed region; Machines there cost more (1 GB example $8.50/month) and egress from `sin` is $0.04/GB (observed).
- Cron (observed): `fly machine run --schedule` starts a Machine hourly, daily, weekly or monthly ("fuzzy"). Fits a daily cleanup Machine.
- Backups (observed, 2026-12-04): the Managed Postgres overview lists "Automatic backups and recovery" and says all plans include high availability and backups. Retention period and point-in-time granularity were not on the pages read (unknown; check `fly mpg backup` docs). Singapore (`sin`) is listed in the regions table, which has an MPG column (observed that the `sin` row carries two check marks; the column order Gateway then MPG is from the table header, so Managed Postgres in Singapore is inferred as available). Sources: <https://fly.io/docs/mpg/overview.md>, <https://fly.io/docs/reference/regions.md>.
- Note (inferred): needs the `flyctl` CLI and a `fly.toml`; slightly more setup than Railway or Render.
- Sources: <https://fly.io/docs/about/pricing/>, <https://fly.io/docs/machines/flyctl/fly-machine-run/>, accessed 2026-12-03; Fly pages marked 2026-12-04 accessed on that date.

## Option 2: Vercel + managed Postgres

- Hobby plan (observed): free, 100 GB fast data transfer, 1,000,000 function invocations, 4 CPU-hours Active CPU, 100 cron jobs per project but **only once per day with hourly precision (+/-59 minutes)**; Pro allows once per minute. Function max duration 300 s on Hobby. The Hobby plan is for personal use (inferred from the plan name; read the current fair-use terms before using it for a public site).
- Node 26 (observed): Vercel lists 26.x as the default, with 24.x and 22.x available.
- Regions (observed): `sin1` (Singapore) and `bom1` (Mumbai) exist.
- Postgres, Neon (observed): Free plan $0, 100 CU-hours/month per project, 1 GB storage per project, scale to zero after 5 minutes idle with a restart of "a few hundred milliseconds", **AWS Singapore (`aws-ap-southeast-1`) is a listed region**. Paid tiers are usage-based. Cold starts add latency on the first query after idle (inferred).
- Fit problems (inferred): serverless instances do not share memory, so the rate limiter needs Redis from day one (Upstash or similar; Upstash free tier is 250 MB data and 500K commands per month, 1 database per free account, observed 2026-12-04 at <https://upstash.com/pricing/redis>; 500K commands/month is about 16,000 a day, so check the rate limiter's command count per request before relying on it); presigned uploads and the S3 bucket work the same; `storage:cleanup` would run as a Vercel Cron hitting a protected route or via GitHub Actions on a schedule, which means writing new code; Prisma on serverless needs pooled connections.
- Sources: <https://vercel.com/docs/plans/hobby>, <https://vercel.com/docs/cron-jobs/usage-and-pricing>, <https://vercel.com/docs/functions/runtimes/node-js/node-js-versions>, <https://vercel.com/docs/regions>, <https://neon.com/pricing>, <https://neon.com/docs/introduction/regions>, accessed 2026-12-03.

## Option 3: VPS with Docker Compose

- Hetzner Cloud (observed): servers in Germany, Finland, **Singapore** and the USA; small plans are listed "starting from" EUR 5.49/month excl. VAT for the Regular Performance line, whose price widget is tagged for Germany, Finland and Singapore, while the EUR 5.99 Cost-Optimized line is tagged Germany and Finland only (observed 2026-12-04 in the page markup; the exact Singapore SKU price and any separate IPv4 charge were not shown, **unknown**; Hetzner's FAQ says prices differ by location because US and Singapore costs are higher, so the Singapore price may be above the "from" figure). Hetzner blocks outbound ports 25 and 465 by default on cloud servers (observed); ports 587 and 2465/2587 are not mentioned as blocked (inferred: Resend SMTP on 587 should work). Sources: <https://www.hetzner.com/cloud>, <https://docs.hetzner.com/cloud/servers/faq/>, <https://docs.hetzner.com/cloud/general/locations/>.
- Not researched in this run (unknown): DigitalOcean pricing (its page returned no readable prices) and any Sri Lankan or Indian VPS vendors.
- Needs (inferred from TODO): Compose file with pinned images and secrets outside the file, Caddy or Traefik for HTTPS, Postgres and Redis containers, a host cron entry or a cron container for `storage:cleanup`, `pg_dump` backups copied off the box (for example to R2), log shipping, OS updates, and a deploy script or GitHub Action over SSH.
- Source: <https://www.hetzner.com/cloud>, accessed 2026-12-03.

## Shared pieces (any option)

### Object storage: Cloudflare R2 (observed)
- Free per month: 10 GB-month storage, 1 million Class A operations, 10 million Class B operations. **No egress charges.** Beyond free: about $0.015/GB-month standard storage (observed; the page lists $0.015 and $0.01 figures, the pairing with classes is inferred).
- S3-compatible, so `UPLOAD_S3_ENDPOINT` points at the R2 endpoint; set CORS for the site origin and decide public base URL vs signed reads (TODO P5 item).
- Source: <https://developers.cloudflare.com/r2/pricing/>, accessed 2026-12-03.

### Email
- Resend Free (observed): $0, 3,000 emails/month, **100 emails/day**, 3 domains; Pro $20/month for 50,000. Resend SMTP (observed 2026-12-04): host `smtp.resend.com`, ports 25/465/587/2465/2587, username `resend`, password is the API key; 465 and 2465 are implicit TLS, 25/587/2587 are STARTTLS; it needs a verified domain and an API key; SMTP shares the API rate limit. That is standard SMTP, so an `SMTP_URL` such as `smtps://resend:<API_KEY>@smtp.resend.com:465` should work with nodemailer (inferred; not tested, and the exact URL form is not on the Resend page). Source: <https://resend.com/docs/send-with-smtp.md>. Platform caveats: Railway Free/Hobby and Render Free block SMTP (above), Hetzner blocks 25 and 465 (use 587 or 2465).
- Brevo (observed): a Free plan exists; the sending limits were not captured (unknown).
- Any option: needs a domain and SPF/DKIM DNS records first, which is why TODO says buy the domain first.
- Sources: <https://resend.com/pricing>, <https://www.brevo.com/pricing/>, accessed 2026-12-03.

## What TODO P5 needs, option by option

| Need | PaaS (Railway / Render / Fly) | Vercel + Neon | VPS |
|---|---|---|---|
| Cron for `storage:cleanup` | Native (Railway cron, Render Cron Job, Fly `--schedule`); image must contain a runnable script (TODO item) | Vercel Cron once per day on Hobby; needs a secured route or a GitHub Actions schedule | System cron or cron container |
| Migrations | `prisma migrate deploy` as release or pre-deploy step; check each platform's release-command feature (not verified) | Run in the build step or a CI job against the Neon URL | Run in the deploy script or an init container |
| Secrets | Platform env vars (dashboard or CLI) | Vercel env vars per environment | `.env` files outside git, or Docker secrets; you manage |
| Logs | Platform log viewers; Render also supports log streams (observed) | Vercel runtime logs (retention not checked, unknown) | `docker logs` plus a shipper you choose |
| Backups | Render paid PITR 3-7 days (observed); Railway volume backups daily/weekly/monthly, kept 6/27/89 days (observed); Fly MPG "automatic backups", retention unknown | Neon: history window setting exists (observed, retention per plan not confirmed) | Your own `pg_dump` to R2; test restores |
| Rate-limit store | One instance: in-memory is enough; scale-out: Redis (Render Key Value has a free plan, observed) | Redis required | Redis container |
| Health endpoint and error tracking | Needs app code (TODO item) on all options | same | same |

## Open questions for the owner

1. Where will most users be? Measure latency from Colombo to Singapore vs Mumbai before locking a region (Render cannot change region later).
2. Is this commercial or revenue-generating? That rules out Vercel Hobby (inferred) and changes how much uptime matters.
3. How much ops work is acceptable? The VPS is cheapest per resource and the most work.
4. Choose an email provider and send one real test mail through nodemailer before relying on `SMTP_URL` (Resend's SMTP settings are documented; Railway Free/Hobby block SMTP).
5. Domain registrar and DNS host (Cloudflare DNS pairs naturally with R2).

## Sources (accessed 2026-12-03 unless marked 2026-12-04)

- Railway: <https://docs.railway.com/reference/pricing/plans>, <https://docs.railway.com/reference/regions>, <https://docs.railway.com/cron-jobs>
- Render: <https://render.com/docs/free.md>, <https://render.com/pricing>, <https://render.com/docs/regions.md>, <https://render.com/docs/postgresql-backups.md>, <https://render.com/docs/cronjobs.md>
- Fly.io: <https://fly.io/docs/about/pricing/>, <https://fly.io/docs/machines/flyctl/fly-machine-run/>
- Vercel: <https://vercel.com/docs/plans/hobby>, <https://vercel.com/docs/cron-jobs/usage-and-pricing>, <https://vercel.com/docs/functions/runtimes/node-js/node-js-versions>, <https://vercel.com/docs/regions>
- Neon: <https://neon.com/pricing>, <https://neon.com/docs/introduction/regions>
- Cloudflare R2: <https://developers.cloudflare.com/r2/pricing/>
- Hetzner: <https://www.hetzner.com/cloud>, <https://docs.hetzner.com/cloud/servers/faq/>, <https://docs.hetzner.com/cloud/general/locations/> (last two accessed 2026-12-04)
- Added 2026-12-04: <https://docs.railway.com/volumes/backups>, <https://docs.railway.com/databases/postgresql>, <https://docs.railway.com/networking/outbound-networking>, <https://fly.io/docs/mpg/overview.md>, <https://fly.io/docs/reference/regions.md>, <https://upstash.com/pricing/redis>, <https://resend.com/docs/send-with-smtp.md>
- Resend: <https://resend.com/pricing>; Brevo: <https://www.brevo.com/pricing/>
