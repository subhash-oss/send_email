// Queries for the recipients table. Every recipient belongs to one form.
import { pool } from './pool.js';

const PUBLIC_COLUMNS =
  'r.id, r.form_id, f.name AS form_name, r.email, r.name, r.status, r.active, r.verification_sent_at, r.verified_at, r.created_at, r.updated_at';
const FROM = 'recipients r JOIN forms f ON f.id = r.form_id';

// One form's recipients, or every recipient when formId is omitted.
export async function listRecipients(formId) {
  const where = formId ? 'WHERE r.form_id = $1' : '';
  const { rows } = await pool.query(
    `SELECT ${PUBLIC_COLUMNS} FROM ${FROM} ${where} ORDER BY lower(f.name), lower(r.name), lower(r.email)`,
    formId ? [formId] : [],
  );
  return rows;
}

export async function getRecipient(id) {
  const { rows } = await pool.query(`SELECT ${PUBLIC_COLUMNS} FROM ${FROM} WHERE r.id = $1`, [id]);
  return rows[0] ?? null;
}

// Throws a Postgres error with code 23505 if the email is already on this form.
export async function createRecipient({ formId, email, name }) {
  const { rows } = await pool.query('INSERT INTO recipients (form_id, email, name) VALUES ($1, $2, $3) RETURNING id', [
    formId,
    email,
    name,
  ]);
  return getRecipient(rows[0].id);
}

// Changing the email resets the recipient to pending (they must verify the new address).
export async function updateRecipient(id, { email, name }) {
  const { rowCount } = await pool.query(
    `UPDATE recipients
     SET name = $3,
         status      = CASE WHEN lower(email) = lower($2) THEN status ELSE 'pending' END,
         verified_at = CASE WHEN lower(email) = lower($2) THEN verified_at ELSE NULL END,
         token_hash  = CASE WHEN lower(email) = lower($2) THEN token_hash ELSE NULL END,
         email = $2,
         updated_at = now()
     WHERE id = $1`,
    [id, email, name],
  );
  return rowCount ? getRecipient(id) : null;
}

export async function deleteRecipient(id) {
  const { rowCount } = await pool.query('DELETE FROM recipients WHERE id = $1', [id]);
  return rowCount > 0;
}

export async function setVerificationToken(id, tokenHash, expiresAt) {
  await pool.query(
    `UPDATE recipients SET token_hash = $2, token_expires_at = $3, verification_sent_at = now(), updated_at = now()
     WHERE id = $1`,
    [id, tokenHash, expiresAt],
  );
}

// Finds the pending recipient for a still-valid token (used to show the confirm page).
export async function findByToken(tokenHash) {
  const { rows } = await pool.query(
    `SELECT r.id, r.email, r.name, f.name AS form_name FROM ${FROM}
     WHERE r.token_hash = $1 AND r.token_expires_at > now() AND r.status = 'pending'`,
    [tokenHash],
  );
  return rows[0] ?? null;
}

// Marks the recipient verified and burns the token so the link can't be reused.
export async function verifyByToken(tokenHash) {
  const { rows } = await pool.query(
    `UPDATE recipients r
     SET status = 'verified', verified_at = now(), token_hash = NULL, token_expires_at = NULL, updated_at = now()
     FROM forms f
     WHERE f.id = r.form_id AND r.token_hash = $1 AND r.token_expires_at > now() AND r.status = 'pending'
     RETURNING r.email, r.name, f.name AS form_name`,
    [tokenHash],
  );
  return rows[0] ?? null;
}

export async function setRecipientActive(id, active) {
  const { rowCount } = await pool.query('UPDATE recipients SET active = $2, updated_at = now() WHERE id = $1', [id, active]);
  return rowCount ? getRecipient(id) : null;
}

// Everyone who receives this form's submissions: verified and switched on.
export async function getActiveVerified(formId) {
  const { rows } = await pool.query(
    `SELECT id, email, name FROM recipients
     WHERE form_id = $1 AND status = 'verified' AND active ORDER BY lower(name), lower(email)`,
    [formId],
  );
  return rows;
}
