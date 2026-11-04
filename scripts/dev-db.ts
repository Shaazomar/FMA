// Runs a real PostgreSQL server from npm-distributed binaries, so development
// and tests work without Docker. Production uses managed PostgreSQL.
//   tsx scripts/dev-db.ts            stays running on port 54329
import EmbeddedPostgres from "embedded-postgres";
import { existsSync } from "node:fs";
import path from "node:path";

export const DEV_PORT = 54329;

export async function startDatabase(dataDir: string, port: number) {
  const pg = new EmbeddedPostgres({
    databaseDir: dataDir,
    user: "sams",
    password: "sams",
    port,
    persistent: true,
    onLog: () => {},
    onError: (e) => console.error("[postgres]", e),
  });
  if (!existsSync(path.join(dataDir, "PG_VERSION"))) await pg.initialise();
  await pg.start();
  const client = pg.getPgClient();
  await client.connect();
  const databases = ["sams", "sams_test"];
  for (const name of databases) {
    const { rowCount } = await client.query("select 1 from pg_database where datname = $1", [name]);
    if (!rowCount) await client.query(`create database ${name}`);
  }
  await client.end();
  return pg;
}

if (process.argv[1]?.endsWith("dev-db.ts")) {
  void startDatabase(path.resolve(".data/postgres"), DEV_PORT).then((pg) => {
    console.log(`PostgreSQL ready on localhost:${DEV_PORT}`);
    const stop = async () => {
      await pg.stop();
      process.exit(0);
    };
    process.on("SIGINT", stop);
    process.on("SIGTERM", stop);
  });
}
