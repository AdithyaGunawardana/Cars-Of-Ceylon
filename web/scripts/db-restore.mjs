// Usage: npm run db:restore -- <file> [--url <postgres url>] [--force] [--docker <container>]
import { createReadStream, existsSync } from "node:fs";
import { resolve } from "node:path";
import { URL_PASSWORD_WARNING, checkDbNameMatch, connArgs, parseArgs, parseDbUrl, parseDumpDbName, redactUrl, run, toolCommand, urlHasPassword } from "./db-backup-lib.mjs";

const HELP = `db:restore - pg_restore a dump into an existing database.
  <file> | --file    dump produced by db:backup
  --url <url>        target connection string (default: DATABASE_URL)
  --force            allow restoring into a database that already has tables (objects are dropped first)
  --allow-db-mismatch  allow restoring a dump taken from a different database name
  --allow-db-mismatch  allow restoring a dump taken from a different database name
  --docker <name>    run psql/pg_restore inside this container when not on PATH`;

async function main() {
  const opts = parseArgs(process.argv.slice(2), process.env);
  if (opts.help) return console.log(HELP);
  if (!opts.file) throw new Error("No dump file given");
  if (!opts.url) throw new Error("No database URL: set DATABASE_URL or pass --url");
  const file = resolve(opts.file);
  if (!existsSync(file)) throw new Error(`Dump not found: ${file}`);
  if (opts.urlFromFlag && urlHasPassword(opts.url)) console.error(URL_PASSWORD_WARNING);
  const conn = parseDbUrl(opts.url);

  const listArgs = ["--list", ...(opts.docker ? [] : [file])];
  const listing = await run(toolCommand("pg_restore", listArgs, conn, opts.docker), opts.docker ? { stdin: createReadStream(file) } : {});
  const source = parseDumpDbName(listing);
  const match = checkDbNameMatch(source, conn.database, opts.allowDbMismatch);
  if (!match.ok) throw new Error(match.message);
  if (source !== conn.database) console.error(`warning: restoring dump of "${source ?? "unknown"}" into "${conn.database}" (--allow-db-mismatch)`);

  const q = "select count(*) from pg_tables where schemaname not in ('pg_catalog','information_schema')";
  const count = await run(toolCommand("psql", [...connArgs(conn), "-d", conn.database, "-tAc", q], conn, opts.docker));
  const tables = Number(count.trim());
  if (tables > 0 && !opts.force) {
    throw new Error(`Refusing to restore: ${conn.database} already has ${tables} tables. Use --force to overwrite.`);
  }

  const args = ["--no-owner", ...(tables > 0 ? ["--clean", "--if-exists"] : []), ...connArgs(conn), "-d", conn.database];
  if (!opts.docker) args.push(file);
  await run(toolCommand("pg_restore", args, conn, opts.docker), opts.docker ? { stdin: createReadStream(file) } : {});
  console.log(`Restored ${file} into ${conn.host}:${conn.port}/${conn.database}`);
}

main().catch((e) => {
  console.error(`db:restore failed: ${redactUrl(e.message)}`);
  process.exit(1);
});
