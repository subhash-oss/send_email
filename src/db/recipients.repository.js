// Queries for the recipients table.
import { pool } from './pool.js';

const PUBLIC_COLUMNS = 'id, email, name, status, active, verification_sent_at, verified_at, created_at, updated_at';

export async function listRecipients() {
  const { rows } = await pool.query(`SELECT ${PUBLIC_COLUMNS} FROM recipients ORDER BY lower(name), lower(email)`);
  return rows;
}

export async function getRecipient(id) {
  const { rows } = await pool.query(`SELECT ${PUBLIC_COLUMNS} FROM recipients WHERE id = $1`, [id]);
  return rows[0] ?? null;
}

// Throws a Postgres error with code 23505 if the email already exists.
export async function createRecipient({ email, name }) {
  const { rows } = await pool.query(
    `INSERT INTO recipients (email, name) VALUES ($1, $2) RETURNING ${PUBLIC_COLUMNS}`,
    [email, name],
  );
  return rows[0];
}

// Changing the email resets the recipient to pending (they must verify the new address).
export async function updateRecipient(id, { email, name }) {
  const { rows } = await pool.query(
    `UPDATE recipients
     SET name = $3,
         status      = CASE WHEN lower(email) = lower($2) THEN status ELSE 'pending' END,
         verified_at = CASE WHEN lower(email) = lower($2) THEN verified_at ELSE NULL END,
         token_hash  = CASE WHEN lower(email) = lower($2) THEN token_hash ELSE NULL END,
         email = $2,
         updated_at = now()
     WHERE id = $1
     RETURNING ${PUBLIC_COLUMNS}`,
    [id, email, name],
  );
  return rows[0] ?? null;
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
    `SELECT id, email, name FROM recipients
     WHERE token_hash = $1 AND token_expires_at > now() AND status = 'pending'`,
    [tokenHash],
  );
  return rows[0] ?? null;
}

// Marks the recipient verified and burns the token so the link can't be reused.
export async function verifyByToken(tokenHash) {
  const { rows } = await pool.query(
    `UPDATE recipients
     SET status = 'verified', verified_at = now(), token_hash = NULL, token_expires_at = NULL, updated_at = now()
     WHERE token_hash = $1 AND token_expires_at > now() AND status = 'pending'
     RETURNING email, name`,
    [tokenHash],
  );
  return rows[0] ?? null;
}

export async function setRecipientActive(id, active) {
  const { rows } = await pool.query(
    `UPDATE recipients SET active = $2, updated_at = now() WHERE id = $1 RETURNING ${PUBLIC_COLUMNS}`,
    [id, active],
  );
  return rows[0] ?? null;
}

// Everyone who receives emails from the send page: verified and switched on.
export async function getActiveVerified() {
  const { rows } = await pool.query(
    `SELECT id, email, name FROM recipients WHERE status = 'verified' AND active ORDER BY lower(name), lower(email)`,
  );
  return rows;
}
