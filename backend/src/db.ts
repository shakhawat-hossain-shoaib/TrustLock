import { readFileSync, readdirSync } from "node:fs";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { sql } from "drizzle-orm";

export const root = process.env.LAB_ROOT ?? "../networks/devnet";
export const pool = new Pool({
  host: process.env.PGHOST ?? "127.0.0.1",
  port: Number(process.env.PGPORT ?? 55432),
  user: "trustlock",
  database: "trustlock",
  max: 5,
  password: readFileSync(
    process.env.DB_PASSWORD_FILE ?? root + "/private/db_password",
    "utf8",
  ).trim(),
});
export const db = drizzle(pool);
export async function migrate() {
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(202613)`);
    await tx.execute(
      sql`create table if not exists migrations(name text primary key)`,
    );
    for (const file of readdirSync("migrations")
      .filter((f) => /^\d+\.sql$/.test(f))
      .sort()) {
      const found = await tx.execute(
        sql`select name from migrations where name=${file}`,
      );
      if (found.rows.length) continue;
      await tx.execute(sql.raw(readFileSync("migrations/" + file, "utf8")));
      await tx.execute(sql`insert into migrations values(${file})`);
    }
  });
}
