// Integration test database.
// - TEST_DATABASE_URL set: migrations are applied to that database (e.g. a Neon branch).
// - Otherwise: an in-memory Postgres (PGlite) is started and the migration SQL is applied.
import { execSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";

export const PGLITE_PORT = 54329;
let server: PGLiteSocketServer | null = null;
let db: PGlite | null = null;

export async function setup() {
  if (process.env.TEST_DATABASE_URL) {
    execSync("npx prisma migrate reset --force --skip-seed", {
      stdio: "inherit",
      env: { ...process.env, DATABASE_URL: process.env.TEST_DATABASE_URL },
    });
    return;
  }
  db = await PGlite.create();
  const dir = join(process.cwd(), "prisma", "migrations");
  for (const m of readdirSync(dir).filter((d) => /^\d+_/.test(d)).sort()) {
    await db.exec(readFileSync(join(dir, m, "migration.sql"), "utf8"));
  }
  server = new PGLiteSocketServer({ db, port: PGLITE_PORT, host: "127.0.0.1", maxConnections: 8 });
  await server.start();
}

export async function teardown() {
  await server?.stop();
  await db?.close();
}
