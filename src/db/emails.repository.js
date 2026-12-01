// Queries for the emails table. All values are passed as parameters ($1, $2, ...), never concatenated.
import { pool } from './pool.js';

export async function addEmail({ recipients, cc, subject, body, status, messageId, accepted, rejected, error }) {
  const { rows } = await pool.query(
    `INSERT INTO emails (recipients, cc, subject, body, status, message_id, accepted, rejected, error)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
    [recipients, cc ?? [], subject, body, status, messageId ?? null, accepted ?? null, rejected ?? null, error ?? null],
  );
  return rows[0].id;
}

export async function listEmails({ q, status, limit = 100, offset = 0 } = {}) {
  const where = [];
  const params = [];
  if (q) {
    params.push(`%${q.replace(/[\\%_]/g, '\\$&')}%`); // escape LIKE wildcards
    const p = `$${params.length}`;
    where.push(
      `(subject ILIKE ${p} OR body ILIKE ${p} OR array_to_string(recipients, ',') ILIKE ${p}` +
        ` OR array_to_string(cc, ',') ILIKE ${p})`,
    );
  }
  if (status === 'sent' || status === 'failed') {
    params.push(status);
    where.push(`status = $${params.length}`);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const countRes = await pool.query(`SELECT count(*)::int AS total FROM emails ${whereSql}`, params);
  const rowsRes = await pool.query(
    `SELECT id, created_at, recipients, cc, subject, body, status, message_id, accepted, rejected, error
     FROM emails ${whereSql}
     ORDER BY created_at DESC, id DESC
     LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, limit, offset],
  );
  return { total: countRes.rows[0].total, rows: rowsRes.rows };
}

export async function getStats() {
  const { rows } = await pool.query(`
    SELECT count(*)::int                                                       AS total,
           count(*) FILTER (WHERE status = 'sent')::int                        AS sent,
           count(*) FILTER (WHERE status = 'failed')::int                      AS failed,
           count(*) FILTER (WHERE created_at >= date_trunc('day', now()))::int AS today
    FROM emails
  `);
  return rows[0];
}
