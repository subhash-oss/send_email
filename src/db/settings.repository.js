// Queries for the settings table. Each setting is one row: key → JSON value.
import { pool } from './pool.js';

const DEFAULTS = { cc: [] };

export async function getSettings() {
  const { rows } = await pool.query('SELECT key, value FROM settings');
  const settings = { ...DEFAULTS };
  for (const { key, value } of rows) if (key in DEFAULTS) settings[key] = value;
  return settings;
}

export async function updateSettings(changes) {
  for (const [key, value] of Object.entries(changes)) {
    if (!(key in DEFAULTS)) continue;
    await pool.query(
      `INSERT INTO settings (key, value, updated_at) VALUES ($1, $2, now())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
      [key, JSON.stringify(value)],
    );
  }
  return getSettings();
}
