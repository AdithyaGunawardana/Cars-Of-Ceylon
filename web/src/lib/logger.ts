// Tiny dependency-free structured logger for server code.
//   - One JSON object per line: { level, time, msg, context? }
//   - Threshold from LOG_LEVEL (debug|info|warn|error|silent), default "info".
//   - Pretty, human-readable output when NODE_ENV=development.
//   - Values under sensitive keys (passwords, tokens, cookies, Authorization, emails...) are redacted.
// reportError() is the seam for a future error-tracking service.

export type LogLevel = "debug" | "info" | "warn" | "error";
type Threshold = LogLevel | "silent";
export type LogContext = Record<string, unknown>;

const LEVELS: Record<Threshold, number> = { debug: 10, info: 20, warn: 30, error: 40, silent: 100 };

export const REDACTED = "[REDACTED]";
const SENSITIVE_KEY = /pass(word|wd)?|token|cookie|authorization|secret|api[-_]?key|e-?mail|session|credential/i;
const MAX_DEPTH = 5;

export function currentThreshold(): Threshold {
  const raw = process.env.LOG_LEVEL?.toLowerCase();
  return raw && raw in LEVELS ? (raw as Threshold) : "info";
}

export function serializeError(error: Error): LogContext {
  return { name: error.name, message: error.message, stack: error.stack };
}

export function redact(value: unknown, depth = 0, seen = new WeakSet<object>()): unknown {
  if (value instanceof Error) return redact(serializeError(value), depth, seen);
  if (typeof value !== "object" || value === null) return value;
  if (seen.has(value)) return "[Circular]";
  if (depth >= MAX_DEPTH) return "[Truncated]";
  seen.add(value);
  if (Array.isArray(value)) return value.map((item) => redact(item, depth + 1, seen));
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    out[key] = SENSITIVE_KEY.test(key) ? REDACTED : redact(item, depth + 1, seen);
  }
  return out;
}

function write(level: LogLevel, msg: string, context?: LogContext) {
  if (LEVELS[level] < LEVELS[currentThreshold()]) return;
  const time = new Date().toISOString();
  const safe = context ? (redact(context) as LogContext) : undefined;
  const sink = level === "error" ? console.error : level === "warn" ? console.warn : console.log;
  if (process.env.NODE_ENV === "development") {
    sink(`${time} ${level.toUpperCase().padEnd(5)} ${msg}${safe ? ` ${JSON.stringify(safe, null, 2)}` : ""}`);
    return;
  }
  sink(JSON.stringify({ level, time, msg, ...(safe ? { context: safe } : {}) }));
}

export const logger = {
  debug: (msg: string, context?: LogContext) => write("debug", msg, context),
  info: (msg: string, context?: LogContext) => write("info", msg, context),
  warn: (msg: string, context?: LogContext) => write("warn", msg, context),
  error: (msg: string, context?: LogContext) => write("error", msg, context),
};

/**
 * Seam for an error-tracking service (Sentry, etc.). Today it only logs. To plug a service in, forward
 * `error` and the (already redacted) `context` to it below. Never throws.
 */
export function reportError(error: unknown, context?: LogContext) {
  try {
    logger.error(error instanceof Error ? error.message : "Unhandled error", { ...context, error });
    // TODO(error-tracking): forward to the chosen service here.
  } catch {
    // Reporting must never break request handling.
  }
}
