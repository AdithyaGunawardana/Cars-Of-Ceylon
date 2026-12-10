// Shared helpers for db-backup.mjs and db-restore.mjs. Plain ESM, no dependencies.
import { spawn } from "node:child_process";

export function redactUrl(text) {
  return String(text).replace(/(\b[a-z][a-z0-9+.-]*:\/\/[^:/?#@\s]*:)[^@\s/]*@/gi, "$1***@");
}

export function parseArgs(argv, env = {}) {
  const opts = {
    url: env.DATABASE_URL ?? "",
    dir: "backups",
    file: "",
    force: false,
    docker: "",
    urlFromFlag: false,
    allowDbMismatch: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const [flag, inline] = arg.includes("=") ? [arg.slice(0, arg.indexOf("=")), arg.slice(arg.indexOf("=") + 1)] : [arg, undefined];
    const value = () => {
      const v = inline ?? argv[++i];
      if (v === undefined || v.startsWith("--")) throw new Error(`${flag} needs a value`);
      return v;
    };
    if (flag === "--url") {
      opts.url = value();
      opts.urlFromFlag = true;
    }
    else if (flag === "--dir") opts.dir = value();
    else if (flag === "--file") opts.file = value();
    else if (flag === "--docker") opts.docker = value();
    else if (flag === "--force") opts.force = true;
    else if (flag === "--allow-db-mismatch") opts.allowDbMismatch = true;
    else if (flag === "--help" || flag === "-h") opts.help = true;
    else if (!arg.startsWith("--") && !opts.file) opts.file = arg;
    else throw new Error(`Unknown argument: ${redactUrl(arg)}`);
  }
  return opts;
}

export function parseDbUrl(url) {
  let u;
  try {
    u = new URL(url);
  } catch {
    throw new Error("Invalid database URL (value not shown)");
  }
  if (!/^postgres(ql)?:$/.test(u.protocol)) throw new Error("Database URL must be postgres:// or postgresql://");
  const database = decodeURIComponent(u.pathname.replace(/^\//, ""));
  if (!database) throw new Error("Database URL has no database name");
  return {
    host: u.hostname || "localhost",
    port: u.port || "5432",
    user: decodeURIComponent(u.username),
    password: decodeURIComponent(u.password),
    database,
  };
}

/** Owner read/write only. Honoured on POSIX; Windows ignores POSIX modes (see docs/BACKUPS.md). */
export const DUMP_FILE_MODE = 0o600;

/** True when the URL embeds a password (never returns or logs the password itself). */
export function urlHasPassword(url) {
  try {
    return new URL(url).password !== "";
  } catch {
    return false;
  }
}

export const URL_PASSWORD_WARNING =
  "warning: --url contains a password, which can leak via shell history and process listings. Set DATABASE_URL in the environment instead.";

/** Extract the source database name from `pg_restore --list` output (header line `; dbname: <name>`). */
export function parseDumpDbName(listOutput) {
  const m = /^;\s*dbname:\s*(.+?)\s*$/m.exec(String(listOutput));
  return m ? m[1] : null;
}

/** Decide whether a restore may proceed given the dump's source DB and the target DB. */
export function checkDbNameMatch(source, target, allowMismatch = false) {
  if (source === null || source === undefined) {
    return { ok: allowMismatch, message: `Cannot read the source database name from the dump header. Pass --allow-db-mismatch to restore into "${target}" anyway.` };
  }
  if (source === target) return { ok: true, message: "" };
  return {
    ok: allowMismatch,
    message: `Dump was taken from database "${source}" but the target is "${target}". Pass --allow-db-mismatch if this is intended (e.g. a restore drill).`,
  };
}

export function backupFileName(database, date = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  const stamp = `${date.getUTCFullYear()}${p(date.getUTCMonth() + 1)}${p(date.getUTCDate())}-${p(date.getUTCHours())}${p(date.getUTCMinutes())}${p(date.getUTCSeconds())}Z`;
  return `${database.replace(/[^a-zA-Z0-9_-]/g, "_")}-${stamp}.dump`;
}

export function connArgs(c) {
  return ["-h", c.host, "-p", c.port, "-U", c.user];
}

/** Build the command line. With docker, the tool runs inside the container (stdin/stdout piped). */
export function toolCommand(tool, args, conn, docker) {
  const env = { PGPASSWORD: conn.password };
  if (docker) {
    return { cmd: "docker", args: ["exec", "-i", "-e", "PGPASSWORD", docker, tool, ...args], env };
  }
  return { cmd: tool, args, env };
}

export function run({ cmd, args, env }, { stdin, stdout } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      env: { ...process.env, ...env },
      stdio: [stdin ? "pipe" : "ignore", stdout ? "pipe" : "pipe", "pipe"],
    });
    let out = "";
    let err = "";
    if (stdout) child.stdout.pipe(stdout);
    else child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    if (stdin) stdin.pipe(child.stdin);
    child.on("error", (e) => reject(new Error(`${cmd} failed to start: ${e.message}. Is it on PATH? Try --docker <container>.`)));
    child.on("close", (code) => {
      if (code === 0) resolve(out);
      else reject(new Error(redactUrl(`${cmd} exited with ${code}: ${err.trim()}`)));
    });
  });
}
