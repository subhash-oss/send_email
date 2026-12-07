// Queries for the emails table: one row per form submission (sent or failed).
// All values are passed as parameters ($1, $2, ...), never concatenated.
import { pool } from './pool.js';

const COLUMNS = `e.id, e.created_at, e.form_id, f.name AS form_name, e.recipients, e.cc, e.subject, e.body, e.data,
  e.status, e.message_id, e.accepted, e.rejected, e.error`;
const FROM = 'emails e LEFT JOIN forms f ON f.id = e.form_id';

export async function addEmail({ formId, data, recipients, cc, subject, body, status, messageId, accepted, rejected, error }) {
  const { rows } = await pool.query(
    `INSERT INTO emails (form_id, data, recipients, cc, subject, body, status, message_id, accepted, rejected, error)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
    [
      formId ?? null,
      data ? JSON.stringify(data) : null,
      recipients,
      cc ?? [],
      subject,
      body,
      status,
      messageId ?? null,
      accepted ?? null,
      rejected ?? null,
      error ?? null,
    ],
  );
  return rows[0].id;
}

// Adds "form_id = $n" to a WHERE list when a form is given.
function formFilter(formId, where, params, col = 'form_id') {
  if (!formId) return;
  params.push(formId);
  where.push(`${col} = $${params.length}`);
}

// `from` / `to` are optional date bounds (inclusive start, exclusive end), e.g. "2026-12-01".
export async function listEmails({ q, status, from, to, formId, limit = 100, offset = 0 } = {}) {
  const where = [];
  const params = [];
  formFilter(formId, where, params, 'e.form_id');
  if (from) {
    params.push(from);
    where.push(`e.created_at >= $${params.length}::timestamptz`);
  }
  if (to) {
    params.push(to);
    where.push(`e.created_at < $${params.length}::timestamptz`);
  }
  if (q) {
    params.push(`%${q.replace(/[\\%_]/g, '\\$&')}%`); // escape LIKE wildcards
    const p = `$${params.length}`;
    where.push(
      `(e.subject ILIKE ${p} OR e.body ILIKE ${p} OR array_to_string(e.recipients, ',') ILIKE ${p}` +
        ` OR array_to_string(e.cc, ',') ILIKE ${p})`,
    );
  }
  if (status === 'sent' || status === 'failed') {
    params.push(status);
    where.push(`e.status = $${params.length}`);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const countRes = await pool.query(`SELECT count(*)::int AS total FROM emails e ${whereSql}`, params);
  const rowsRes = await pool.query(
    `SELECT ${COLUMNS} FROM ${FROM} ${whereSql}
     ORDER BY e.created_at DESC, e.id DESC
     LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, limit, offset],
  );
  return { total: countRes.rows[0].total, rows: rowsRes.rows };
}

export async function getStats(formId) {
  const where = [];
  const params = [];
  formFilter(formId, where, params);
  const { rows } = await pool.query(
    `SELECT count(*)::int                                                       AS total,
            count(*) FILTER (WHERE status = 'sent')::int                        AS sent,
            count(*) FILTER (WHERE status = 'failed')::int                      AS failed,
            count(*) FILTER (WHERE created_at >= date_trunc('day', now()))::int AS today
     FROM emails ${where.length ? `WHERE ${where.join(' AND ')}` : ''}`,
    params,
  );
  return rows[0];
}

export async function getEmailById(id) {
  const { rows } = await pool.query(`SELECT ${COLUMNS} FROM ${FROM} WHERE e.id = $1`, [id]);
  return rows[0] ?? null;
}

// Sent/failed counts per day for the last `days` days (days with no emails are included as zeros).
export async function getDailyCounts(days, formId) {
  const params = [days];
  let formSql = '';
  if (formId) {
    params.push(formId);
    formSql = 'AND e.form_id = $2';
  }
  const { rows } = await pool.query(
    `SELECT to_char(d.day, 'YYYY-MM-DD') AS day,
            count(e.id) FILTER (WHERE e.status = 'sent')::int   AS sent,
            count(e.id) FILTER (WHERE e.status = 'failed')::int AS failed
     FROM generate_series(date_trunc('day', now()) - ($1::int - 1) * interval '1 day', date_trunc('day', now()), interval '1 day') AS d(day)
     LEFT JOIN emails e ON e.created_at >= d.day AND e.created_at < d.day + interval '1 day' ${formSql}
     GROUP BY d.day ORDER BY d.day`,
    params,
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
