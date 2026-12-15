// Applies db/schema.sql to DATABASE_URL. Usage: node --env-file=.env.local scripts/migrate.mjs
import { Pool } from "@neondatabase/serverless";
import { readFileSync } from "node:fs";
const sql = readFileSync(new URL("../db/schema.sql", import.meta.url), "utf8");
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
await pool.query(sql);
const r = await pool.query("select count(*)::int as n from families");
console.log("schema applied; families:", r.rows[0].n);
await pool.end();
