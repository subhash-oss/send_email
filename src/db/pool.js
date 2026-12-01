// PostgreSQL connection pool and startup setup (create database if missing, apply schema).
import pg from 'pg';
import { readFile } from 'node:fs/promises';
import { config } from '../config.js';

export const pool = new pg.Pool({ connectionString: config.databaseUrl });

pool.on('error', (err) => console.error('Unexpected database error:', err.message));

// If the database named in DATABASE_URL doesn't exist yet, create it via the default "postgres" database.
async function ensureDatabase() {
  try {
    await pool.query('SELECT 1');
  } catch (err) {
    if (err.code !== '3D000') throw err; // 3D000 = database does not exist
    const url = new URL(config.databaseUrl);
    const name = decodeURIComponent(url.pathname.slice(1));
    if (!/^[A-Za-z0-9_]+$/.test(name)) throw new Error(`Database "${name}" does not exist; please create it manually.`);
    url.pathname = '/postgres';
    const admin = new pg.Client({ connectionString: url.toString() });
    await admin.connect();
    try {
      await admin.query(`CREATE DATABASE "${name}"`);
      console.log(`Created database "${name}"`);
    } finally {
      await admin.end();
    }
  }
}

export async function initDb() {
  if (!config.databaseUrl) throw new Error('DATABASE_URL is not set in .env');
  await ensureDatabase();
  const schema = await readFile(new URL('./schema.sql', import.meta.url), 'utf8');
  await pool.query(schema);
}
