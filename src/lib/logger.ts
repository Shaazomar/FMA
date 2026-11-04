// Structured JSON logs. Anything that looks like a credential is redacted, so
// a careless log call cannot leak one.
const SENSITIVE = /pass(word)?|secret|token|authorization|api[-_]?key|cookie|signature|card/i;

// Values are masked too, because a driver error can quote a connection string
// in its message whatever the field is called.
export function maskSecrets(text: string) {
  return text
    .replace(/(postgres(?:ql)?:\/\/[^:/\s@]+:)[^@\s]+@/gi, "$1***@")
    .replace(/\bnpg_[A-Za-z0-9]+/g, "npg_***");
}

function redact(value: unknown, depth = 0): unknown {
  if (depth > 5) return "[truncated]";
  if (typeof value === "string") return maskSecrets(value);
  if (value instanceof Error) return { name: value.name, message: maskSecrets(value.message), stack: value.stack && maskSecrets(value.stack) };
  if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1));
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, SENSITIVE.test(k) ? "[redacted]" : redact(v, depth + 1)]),
    );
  }
  return value;
}

function write(level: "info" | "warn" | "error", message: string, context?: Record<string, unknown>) {
  const entry = JSON.stringify({ level, message: maskSecrets(message), time: new Date().toISOString(), ...(redact(context ?? {}) as object) });
  if (level === "error") console.error(entry);
  else if (level === "warn") console.warn(entry);
  else console.log(entry);
}

export const logger = {
  info: (message: string, context?: Record<string, unknown>) => write("info", message, context),
  warn: (message: string, context?: Record<string, unknown>) => write("warn", message, context),
  error: (message: string, context?: Record<string, unknown>) => write("error", message, context),
};
