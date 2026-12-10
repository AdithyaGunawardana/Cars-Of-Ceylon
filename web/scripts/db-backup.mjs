// Usage: npm run db:backup -- [--url <postgres url>] [--dir <dir>] [--docker <container>]
import { createWriteStream, mkdirSync, statSync, unlinkSync } from "node:fs";
import { join, resolve } from "node:path";
import { DUMP_FILE_MODE, URL_PASSWORD_WARNING, backupFileName, connArgs, parseArgs, parseDbUrl, redactUrl, run, toolCommand, urlHasPassword } from "./db-backup-lib.mjs";

const HELP = `db:backup - pg_dump -Fc into a timestamped file.
  --url <url>        connection string (default: DATABASE_URL)
  --dir <dir>        output directory (default: ./backups, git-ignored)
  --docker <name>    run pg_dump inside this container when it is not on PATH`;

async function main() {
  const opts = parseArgs(process.argv.slice(2), process.env);
  if (opts.help) return console.log(HELP);
  if (!opts.url) throw new Error("No database URL: set DATABASE_URL or pass --url");
  if (opts.urlFromFlag && urlHasPassword(opts.url)) console.error(URL_PASSWORD_WARNING);
  const conn = parseDbUrl(opts.url);
  const dir = resolve(opts.dir);
  mkdirSync(dir, { recursive: true });
  const file = join(dir, backupFileName(conn.database));
  const out = createWriteStream(file, { mode: DUMP_FILE_MODE });
  const done = new Promise((res, rej) => out.on("finish", res).on("error", rej));
  const cmd = toolCommand("pg_dump", ["-Fc", ...connArgs(conn), "-d", conn.database], conn, opts.docker);
  try {
    await run(cmd, { stdout: out });
    await done;
  } catch (e) {
    out.destroy();
    try { unlinkSync(file); } catch {}
    throw e;
  }
  console.log(`Backup written: ${file} (${statSync(file).size} bytes) from ${conn.host}:${conn.port}/${conn.database}`);
}

main().catch((e) => {
  console.error(`db:backup failed: ${redactUrl(e.message)}`);
  process.exit(1);
});
