// Queries for the forms table.
import { pool } from './pool.js';

const COLUMNS = 'id, slug, name, description, fields, cc, email_subject, success_message, accepting, created_at, updated_at';
const EDITABLE = ['slug', 'name', 'description', 'fields', 'cc', 'email_subject', 'success_message', 'accepting'];

// All forms with their counts, for the dashboard list.
export async function listForms() {
  const { rows } = await pool.query(`
    SELECT f.id, f.slug, f.name, f.description, f.fields, f.accepting, f.created_at,
           coalesce(e.total, 0)  AS submissions,
           coalesce(e.today, 0)  AS today,
           coalesce(e.failed, 0) AS failed,
           coalesce(r.active_verified, 0) AS active_recipients,
           coalesce(r.total, 0)           AS recipients
    FROM forms f
    LEFT JOIN (
      SELECT form_id, count(*)::int AS total,
             count(*) FILTER (WHERE created_at >= date_trunc('day', now()))::int AS today,
             count(*) FILTER (WHERE status = 'failed')::int AS failed
      FROM emails GROUP BY form_id
    ) e ON e.form_id = f.id
    LEFT JOIN (
      SELECT form_id, count(*)::int AS total,
             count(*) FILTER (WHERE status = 'verified' AND active)::int AS active_verified
      FROM recipients GROUP BY form_id
    ) r ON r.form_id = f.id
    ORDER BY lower(f.name), f.id`);
  return rows;
}

export async function getForm(id) {
  const { rows } = await pool.query(`SELECT ${COLUMNS} FROM forms WHERE id = $1`, [id]);
  return rows[0] ?? null;
}

export async function getFormBySlug(slug) {
  const { rows } = await pool.query(`SELECT ${COLUMNS} FROM forms WHERE slug = $1`, [slug]);
  return rows[0] ?? null;
}

// Throws a Postgres error with code 23505 if the slug is taken.
export async function createForm({ slug, name, fields }) {
  const { rows } = await pool.query(
    `INSERT INTO forms (slug, name, fields) VALUES ($1, $2, $3) RETURNING ${COLUMNS}`,
    [slug, name, JSON.stringify(fields)],
  );
  return rows[0];
}

// Updates only the given columns. Throws code 23505 if the new slug is taken.
export async function updateForm(id, changes) {
  const sets = [];
  const params = [id];
  for (const col of EDITABLE) {
    if (!(col in changes)) continue;
    params.push(col === 'fields' ? JSON.stringify(changes[col]) : changes[col]);
    sets.push(`${col} = $${params.length}`);
  }
  if (!sets.length) return getForm(id);
  const { rows } = await pool.query(
    `UPDATE forms SET ${sets.join(', ')}, updated_at = now() WHERE id = $1 RETURNING ${COLUMNS}`,
    params,
  );
  return rows[0] ?? null;
}

// Recipients go with the form; its email history is kept (form_id becomes NULL).
export async function deleteForm(id) {
  const { rowCount } = await pool.query('DELETE FROM forms WHERE id = $1', [id]);
  return rowCount > 0;
}
