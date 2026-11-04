// Copies application data from the local database into another database that
// has the same migrations applied. It refuses to write unless every table it
// would fill is empty, runs in one transaction, and commits only after each
// table's row count and content fingerprint match the source exactly.
// Nothing is deleted or changed in either database beyond the inserts.
//   npx tsx scripts/copy-data.ts .env.neon
// The source is the local development database. The target is the env file's
// DATABASE_URL_UNPOOLED (direct connection), or DATABASE_URL.
import { readFileSync } from "node:fs";
import { parse } from "dotenv";
import pg from "pg";

const SOURCE = "postgresql://sams:sams@localhost:54329/sams";

// Machine-specific or short-lived: copying these would carry over sessions,
// counters and one-time tokens that belong to the old environment.
const SKIP = new Set(["_prisma_migrations", "Session", "AuthToken", "RateLimitBucket", "JobRun"]);

const raw = { getTypeParser: () => (value: string) => value };

async function connect(url: string) {
  const client = new pg.Client({ connectionString: url.replace(/sslmode=require\b/, "sslmode=verify-full"), enableChannelBinding: /channel_binding=require/.test(url) });
  await client.connect();
  // Identical text output on both sides, so content fingerprints are comparable.
  await client.query("SET TimeZone = 'UTC'; SET DateStyle = 'ISO, MDY'; SET extra_float_digits = 1");
  return client;
}

const rows = async (client: pg.Client, text: string, values: unknown[] = []) => (await client.query({ text, values, types: raw })).rows;

async function migrations(client: pg.Client) {
  return (await rows(client, "select migration_name || ':' || checksum k from _prisma_migrations where finished_at is not null and rolled_back_at is null order by 1")).map((r) => r.k).join(",");
}

// Parents before children, from the foreign keys themselves.
async function tableOrder(client: pg.Client) {
  const tables = (await rows(client, "select tablename t from pg_tables where schemaname = 'public'")).map((r) => r.t as string).filter((t) => !SKIP.has(t));
  const edges = await rows(client, "select conrelid::regclass::text child, confrelid::regclass::text parent from pg_constraint where contype = 'f' and connamespace = 'public'::regnamespace");
  const unquote = (name: string) => name.replace(/^"|"$/g, "");
  const parents = new Map(tables.map((t) => [t, new Set<string>()]));
  for (const e of edges) {
    const child = unquote(e.child);
    const parent = unquote(e.parent);
    if (child !== parent && parents.has(child) && parents.has(parent)) parents.get(child)!.add(parent);
  }
  const ordered: string[] = [];
  const done = new Set<string>();
  while (ordered.length < tables.length) {
    const ready = tables.filter((t) => !done.has(t) && [...parents.get(t)!].every((p) => done.has(p)));
    if (ready.length === 0) throw new Error("Foreign keys form a cycle; cannot order the copy.");
    for (const t of ready.sort()) {
      ordered.push(t);
      done.add(t);
    }
  }
  return ordered;
}

async function columns(client: pg.Client, table: string) {
  return rows(
    client,
    `select a.attname as name, format_type(a.atttypid, a.atttypmod) as type
       from pg_attribute a where a.attrelid = $1::regclass and a.attnum > 0 and not a.attisdropped and a.attgenerated = ''
      order by a.attnum`,
    [`"${table}"`],
  ) as Promise<{ name: string; type: string }[]>;
}

async function fingerprint(client: pg.Client, table: string) {
  const [r] = await rows(client, `select count(*)::text n, md5(coalesce(string_agg(t::text, '|' order by t::text), '')) h from "${table}" t`);
  return `${r.n}:${r.h}`;
}

async function main() {
  const file = process.argv[2];
  if (!file) throw new Error("Usage: npx tsx scripts/copy-data.ts <target env file>");
  const env = parse(readFileSync(file));
  const targetUrl = env.DATABASE_URL_UNPOOLED ?? env.DATABASE_URL;
  if (!targetUrl) throw new Error(`${file} has no DATABASE_URL`);
  const same = (a: URL, b: URL) => a.hostname === b.hostname && (a.port || "5432") === (b.port || "5432") && a.pathname === b.pathname;
  if (same(new URL(targetUrl), new URL(SOURCE))) throw new Error("The target is the source database itself.");

  const source = await connect(SOURCE);
  await source.query("SET default_transaction_read_only = on");
  const target = await connect(targetUrl);
  console.log(`Source: local database. Target: ${new URL(targetUrl).hostname}`);

  if ((await migrations(source)) !== (await migrations(target))) throw new Error("The two databases have different migrations applied. Migrate the target first.");

  const order = await tableOrder(source);
  const occupied = [];
  for (const table of order) if ((await rows(target, `select 1 from "${table}" limit 1`)).length) occupied.push(table);
  if (occupied.length) throw new Error(`Target is not empty; nothing was copied. Tables with rows: ${occupied.join(", ")}`);

  await target.query("BEGIN");
  try {
    let total = 0;
    for (const table of order) {
      const cols = await columns(source, table);
      const data = (await source.query({ text: `select ${cols.map((c) => `"${c.name}"`).join(", ")} from "${table}"`, rowMode: "array", types: raw })).rows as unknown[][];
      const batch = Math.max(1, Math.floor(30_000 / cols.length));
      for (let start = 0; start < data.length; start += batch) {
        const chunk = data.slice(start, start + batch);
        const values: unknown[] = [];
        const tuples = chunk.map((row) => `(${row.map((value, i) => `$${values.push(value)}::${cols[i].type}`).join(", ")})`);
        await target.query(`insert into "${table}" (${cols.map((c) => `"${c.name}"`).join(", ")}) values ${tuples.join(", ")}`, values);
      }
      total += data.length;
      console.log(`  ${table.padEnd(26)} ${String(data.length).padStart(5)} rows`);
    }

    // Numbering continues from where the local database left off.
    for (const s of await rows(source, "select sequencename n, last_value v, (last_value is not null) used from pg_sequences where schemaname = 'public'")) {
      if (s.used) await target.query("select setval($1, $2::bigint, true)", [`"${s.n}"`, s.v]);
      console.log(`  sequence ${s.n} -> ${s.used ? s.v : "unused"}`);
    }

    const mismatched = [];
    for (const table of order) if ((await fingerprint(source, table)) !== (await fingerprint(target, table))) mismatched.push(table);
    if (mismatched.length) throw new Error(`Copied data does not match the source in: ${mismatched.join(", ")}`);

    await target.query("COMMIT");
    console.log(`Committed ${total} rows across ${order.length} tables. Every table matches the source exactly.`);
  } catch (error) {
    await target.query("ROLLBACK");
    console.error("Rolled back; the target is unchanged.");
    throw error;
  } finally {
    await source.end();
    await target.end();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
