// /api/recipients/:id: edit, delete, switch on/off and resend verification for one recipient.
// Listing and adding happen per form, in forms.routes.js.
import { Router } from 'express';
import { getRecipient, updateRecipient, deleteRecipient, setRecipientActive } from '../db/recipients.repository.js';
import { sendVerificationEmail } from '../services/verification.js';
import { isValidEmail } from '../utils/email.js';

const router = Router();
const RESEND_COOLDOWN_MS = 60 * 1000;
const MAX_NAME = 100;

function parseId(req, res) {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid recipient id.' });
    return null;
  }
  return id;
}

// Checks { email, name } in the request body; answers 400 and returns null when invalid.
export function parseRecipientBody(req, res) {
  const email = String(req.body?.email ?? '').trim();
  const name = String(req.body?.name ?? '').trim();
  if (!isValidEmail(email)) {
    res.status(400).json({ error: 'Enter a valid email address.' });
    return null;
  }
  if (name.length > MAX_NAME) {
    res.status(400).json({ error: `Name must be at most ${MAX_NAME} characters.` });
    return null;
  }
  return { email, name };
}

export const isDuplicate = (err) => err.code === '23505';

// Sends the verification email; a failure is reported to the caller but doesn't undo the save.
export async function trySendVerification(recipient) {
  try {
    await sendVerificationEmail(recipient);
    return null;
  } catch (err) {
    console.error(`Verification email to ${recipient.email} failed:`, err.message);
    return err.message;
  }
}

router.put('/recipients/:id', async (req, res) => {
  const id = parseId(req, res);
  if (id === null) return;
  const body = parseRecipientBody(req, res);
  if (!body) return;

  const before = await getRecipient(id);
  if (!before) return res.status(404).json({ error: 'Recipient not found.' });

  let recipient;
  try {
    recipient = await updateRecipient(id, body);
  } catch (err) {
    if (isDuplicate(err)) return res.status(409).json({ error: 'Another recipient on this form already uses this email.' });
    throw err;
  }

  // A new address must be verified again.
  let verificationError = null;
  if (before.email.toLowerCase() !== recipient.email.toLowerCase()) {
    verificationError = await trySendVerification(recipient);
    recipient = await getRecipient(id);
  }
  res.json({ recipient, verificationError });
});

// Switches whether this recipient receives the form's submissions.
router.patch('/recipients/:id/active', async (req, res) => {
  const id = parseId(req, res);
  if (id === null) return;
  const active = req.body?.active;
  if (typeof active !== 'boolean') return res.status(400).json({ error: '"active" must be true or false.' });
  const recipient = await setRecipientActive(id, active);
  if (!recipient) return res.status(404).json({ error: 'Recipient not found.' });
  res.json({ recipient });
});

router.delete('/recipients/:id', async (req, res) => {
  const id = parseId(req, res);
  if (id === null) return;
  if (!(await deleteRecipient(id))) return res.status(404).json({ error: 'Recipient not found.' });
  res.status(204).end();
});

router.post('/recipients/:id/resend', async (req, res) => {
  const id = parseId(req, res);
  if (id === null) return;
  const recipient = await getRecipient(id);
  if (!recipient) return res.status(404).json({ error: 'Recipient not found.' });
  if (recipient.status === 'verified') return res.status(400).json({ error: 'This recipient is already verified.' });

  const sentAt = recipient.verification_sent_at ? new Date(recipient.verification_sent_at).getTime() : 0;
  const waitMs = sentAt + RESEND_COOLDOWN_MS - Date.now();
  if (waitMs > 0) {
    return res.status(429).json({ error: `Please wait ${Math.ceil(waitMs / 1000)} seconds before resending.` });
  }

  const verificationError = await trySendVerification(recipient);
  if (verificationError) return res.status(502).json({ error: `Could not send: ${verificationError}` });
  res.json({ recipient: await getRecipient(id) });
});

export default router;
