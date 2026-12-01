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

// `from` / `to` are optional date bounds (inclusive start, exclusive end), e.g. "2026-12-01".
export async function listEmails({ q, status, from, to, limit = 100, offset = 0 } = {}) {
  const where = [];
  const params = [];
  if (from) {
    params.push(from);
    where.push(`created_at >= $${params.length}::timestamptz`);
  }
  if (to) {
    params.push(to);
    where.push(`created_at < $${params.length}::timestamptz`);
  }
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

export async function getEmailById(id) {
  const { rows } = await pool.query(
    `SELECT id, created_at, recipients, cc, subject, body, status, message_id, accepted, rejected, error
     FROM emails WHERE id = $1`,
    [id],
  );
  return rows[0] ?? null;
}

// Sent/failed counts per day for the last `days` days (days with no emails are included as zeros).
export async function getDailyCounts(days) {
  const { rows } = await pool.query(
    `SELECT to_char(d.day, 'YYYY-MM-DD') AS day,
            count(e.id) FILTER (WHERE e.status = 'sent')::int   AS sent,
            count(e.id) FILTER (WHERE e.status = 'failed')::int AS failed
     FROM generate_series(date_trunc('day', now()) - ($1::int - 1) * interval '1 day', date_trunc('day', now()), interval '1 day') AS d(day)
     LEFT JOIN emails e ON e.created_at >= d.day AND e.created_at < d.day + interval '1 day'
     GROUP BY d.day ORDER BY d.day`,
    [days],
  );
  return rows;
}

// Who receives the most email (To and CC), with how many of those sends failed.
export async function getTopRecipients(limit) {
  const { rows } = await pool.query(
    `SELECT lower(addr) AS email, count(*)::int AS emails,
            count(*) FILTER (WHERE status = 'failed')::int AS failed
     FROM emails, unnest(recipients || coalesce(cc, '{}')) AS addr
     GROUP BY lower(addr) ORDER BY emails DESC, email LIMIT $1`,
    [limit],
  );
  return rows;
}
