// Read-only. Compares the database structure of two environments: tables,
// columns, indexes, constraints (including the hand-written exclusion and check
// constraints), enums, sequences, extensions and applied migrations.
//   npx tsx scripts/schema-compare.ts .env .env.neon
// Each file's DATABASE_URL_UNPOOLED is used if present, otherwise DATABASE_URL.
// Connection strings are never printed.
import { readFileSync } from "node:fs";
import { parse } from "dotenv";
import pg from "pg";

const SNAPSHOT: Record<string, string> = {
  tables: "select table_name as k from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE'",
  columns: `select table_name || '.' || column_name || ' ' || udt_name || case when is_nullable = 'NO' then ' not null' else '' end || coalesce(' default ' || column_default, '') as k
            from information_schema.columns where table_schema = 'public'`,
  indexes: "select indexdef as k from pg_indexes where schemaname = 'public'",
  constraints: "select conrelid::regclass::text || ' ' || conname || ' ' || pg_get_constraintdef(oid) as k from pg_constraint where connamespace = 'public'::regnamespace",
  enums: "select t.typname || '=' || string_agg(e.enumlabel, ',' order by e.enumsortorder) as k from pg_type t join pg_enum e on e.enumtypid = t.oid group by t.typname",
  sequences: "select sequencename as k from pg_sequences where schemaname = 'public'",
  extensions: "select extname as k from pg_extension",
  migrations: "select migration_name || ' ' || checksum as k from _prisma_migrations where finished_at is not null and rolled_back_at is null",
};

function urlFrom(file: string) {
  const env = parse(readFileSync(file));
  const url = env.DATABASE_URL_UNPOOLED ?? env.DATABASE_URL;
  if (!url) throw new Error(`${file} has no DATABASE_URL`);
  return url;
}

async function snapshot(url: string) {
  const client = new pg.Client({ connectionString: url.replace(/sslmode=require\b/, "sslmode=verify-full") });
  await client.connect();
  await client.query("SET default_transaction_read_only = on");
  const out: Record<string, Set<string>> = {};
  for (const [name, sql] of Object.entries(SNAPSHOT)) out[name] = new Set((await client.query(sql)).rows.map((r) => r.k as string));
  const host = new URL(url).hostname;
  await client.end();
  return { host, out };
}

async function main() {
  const [leftFile, rightFile] = process.argv.slice(2);
  if (!leftFile || !rightFile) throw new Error("Usage: npx tsx scripts/schema-compare.ts <env-file> <env-file>");
  const [left, right] = await Promise.all([snapshot(urlFrom(leftFile)), snapshot(urlFrom(rightFile))]);
  console.log(`Comparing ${left.host} (${leftFile}) with ${right.host} (${rightFile})`);
  let differences = 0;
  for (const name of Object.keys(SNAPSHOT)) {
    const onlyLeft = [...left.out[name]].filter((k) => !right.out[name].has(k));
    const onlyRight = [...right.out[name]].filter((k) => !left.out[name].has(k));
    differences += onlyLeft.length + onlyRight.length;
    const status = onlyLeft.length || onlyRight.length ? "DIFFERENT" : "identical";
    console.log(`  ${name.padEnd(12)} ${String(left.out[name].size).padStart(4)} vs ${String(right.out[name].size).padStart(4)}  ${status}`);
    for (const k of onlyLeft) console.log(`      only in ${leftFile}: ${k}`);
    for (const k of onlyRight) console.log(`      only in ${rightFile}: ${k}`);
  }
  console.log(differences === 0 ? "Structures match." : `${differences} differences.`);
  process.exitCode = differences === 0 ? 0 : 1;
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(2);
});
